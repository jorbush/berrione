use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use berrione_core::{DriveClientConfig, GoogleDriveClient};
use chrono::{DateTime, Duration, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::time::Duration as StdDuration;
use thiserror::Error;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tracing::warn;

const KEYRING_SERVICE: &str = "com.berrione.desktop";
const KEYRING_ACCOUNT: &str = "gdrive_oauth_tokens";
const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const GOOGLE_DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive";

#[derive(Debug, Error)]
pub enum AuthError {
    #[error("OAuth flow error: {0}")]
    OAuth(String),

    #[error("OS keychain error: {0}")]
    Keychain(String),

    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Core error: {0}")]
    Core(#[from] berrione_core::CoreError),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredDriveTokens {
    pub client_id: String,
    pub client_secret: Option<String>,
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: DateTime<Utc>,
    pub account_email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveAuthStatus {
    pub connected: bool,
    pub account_email: Option<String>,
    pub has_env_client_id: bool,
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    access_token: String,
    expires_in: i64,
    refresh_token: Option<String>,
}

/// Loads saved OAuth tokens from the native OS keychain (macOS Keychain / Windows Credential Manager / Linux keyutils).
pub fn load_tokens_from_keychain() -> Option<StoredDriveTokens> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT).ok()?;
    let raw = entry.get_password().ok()?;
    serde_json::from_str(&raw).ok()
}

/// Persists OAuth tokens securely in the native OS keychain.
pub fn save_tokens_to_keychain(tokens: &StoredDriveTokens) -> Result<(), AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|e| AuthError::Keychain(e.to_string()))?;
    let serialized =
        serde_json::to_string(tokens).map_err(|e| AuthError::Keychain(e.to_string()))?;
    entry
        .set_password(&serialized)
        .map_err(|e| AuthError::Keychain(e.to_string()))?;
    Ok(())
}

/// Removes OAuth tokens from the OS keychain.
pub fn delete_tokens_from_keychain() -> Result<(), AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|e| AuthError::Keychain(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(err) => Err(AuthError::Keychain(err.to_string())),
    }
}

/// Generates a cryptographically random PKCE verifier and matching `S256` challenge.
pub fn generate_pkce_pair() -> (String, String) {
    let mut verifier_bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut verifier_bytes);
    let verifier = URL_SAFE_NO_PAD.encode(verifier_bytes);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    (verifier, challenge)
}

/// Runs RFC 8252 loopback OAuth 2.0 PKCE authentication using the user's system browser.
pub async fn run_oauth_pkce_flow<F>(
    client_id: String,
    client_secret: Option<String>,
    open_browser: F,
) -> Result<StoredDriveTokens, AuthError>
where
    F: FnOnce(&str) -> Result<(), String>,
{
    let trimmed_id = client_id.trim().to_string();
    if trimmed_id.is_empty() {
        return Err(AuthError::OAuth(
            "Google Cloud OAuth Client ID is required".to_string(),
        ));
    }

    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let port = listener.local_addr()?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");

    let (code_verifier, code_challenge) = generate_pkce_pair();
    let state = uuid::Uuid::new_v4().to_string();

    let mut auth_url =
        url::Url::parse(GOOGLE_AUTH_ENDPOINT).map_err(|e| AuthError::OAuth(e.to_string()))?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &trimmed_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", GOOGLE_DRIVE_SCOPE)
        .append_pair("code_challenge", &code_challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("state", &state);

    open_browser(auth_url.as_str()).map_err(AuthError::OAuth)?;

    let code = tokio::time::timeout(
        StdDuration::from_secs(180),
        await_loopback_callback(listener, &state),
    )
    .await
    .map_err(|_| AuthError::OAuth("OAuth sign-in timed out after 3 minutes".to_string()))??;

    let http = reqwest::Client::new();
    let mut form: HashMap<&str, String> = HashMap::new();
    form.insert("client_id", trimmed_id.clone());
    if let Some(ref secret) = client_secret
        && !secret.trim().is_empty()
    {
        form.insert("client_secret", secret.trim().to_string());
    }
    form.insert("code", code);
    form.insert("code_verifier", code_verifier);
    form.insert("grant_type", "authorization_code".to_string());
    form.insert("redirect_uri", redirect_uri);

    let resp = http.post(GOOGLE_TOKEN_ENDPOINT).form(&form).send().await?;
    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(AuthError::OAuth(format!("Token exchange failed: {body}")));
    }

    let token_res: GoogleTokenResponse = resp.json().await?;
    let expires_at = Utc::now() + Duration::seconds(token_res.expires_in.max(60));

    let temp_client = GoogleDriveClient::new(DriveClientConfig::new(
        token_res.access_token.clone(),
        "google-drive",
    ))?;
    let account_email = temp_client
        .fetch_user_email()
        .await
        .unwrap_or_else(|_| "Google Drive Account".to_string());

    let tokens = StoredDriveTokens {
        client_id: trimmed_id,
        client_secret,
        access_token: token_res.access_token,
        refresh_token: token_res.refresh_token,
        expires_at,
        account_email,
    };

    if let Err(err) = save_tokens_to_keychain(&tokens) {
        warn!(error = %err, "Failed to persist Google Drive tokens to OS keychain; keeping in memory for this session");
    }

    Ok(tokens)
}

/// Refreshes an expired access token using the saved refresh token.
pub async fn refresh_if_needed(tokens: &StoredDriveTokens) -> Result<StoredDriveTokens, AuthError> {
    if tokens.expires_at > Utc::now() + Duration::seconds(60) {
        return Ok(tokens.clone());
    }

    let Some(ref refresh_token) = tokens.refresh_token else {
        return Err(AuthError::OAuth(
            "Access token expired and no refresh token is available; please reconnect Google Drive"
                .to_string(),
        ));
    };

    let http = reqwest::Client::new();
    let mut form: HashMap<&str, String> = HashMap::new();
    form.insert("client_id", tokens.client_id.clone());
    if let Some(ref secret) = tokens.client_secret
        && !secret.trim().is_empty()
    {
        form.insert("client_secret", secret.clone());
    }
    form.insert("refresh_token", refresh_token.clone());
    form.insert("grant_type", "refresh_token".to_string());

    let resp = http.post(GOOGLE_TOKEN_ENDPOINT).form(&form).send().await?;
    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(AuthError::OAuth(format!("Token refresh failed: {body}")));
    }

    let refreshed: GoogleTokenResponse = resp.json().await?;
    let mut updated = tokens.clone();
    updated.access_token = refreshed.access_token;
    updated.expires_at = Utc::now() + Duration::seconds(refreshed.expires_in.max(60));
    if let Some(new_refresh) = refreshed.refresh_token {
        updated.refresh_token = Some(new_refresh);
    }

    let _ = save_tokens_to_keychain(&updated);
    Ok(updated)
}

async fn await_loopback_callback(
    listener: TcpListener,
    expected_state: &str,
) -> Result<String, AuthError> {
    let (mut stream, _) = listener.accept().await?;
    let mut buf = [0u8; 4096];
    let n = stream.read(&mut buf).await?;
    let req_text = String::from_utf8_lossy(&buf[..n]);
    let first_line = req_text.lines().next().unwrap_or_default();
    let target = first_line.split_whitespace().nth(1).unwrap_or("/");

    let parsed = url::Url::parse(&format!("http://127.0.0.1{target}"))
        .map_err(|e| AuthError::OAuth(e.to_string()))?;
    let params: HashMap<String, String> = parsed.query_pairs().into_owned().collect();

    if let Some(error) = params.get("error") {
        let body = "<html><body style='font-family:sans-serif;padding:40px'><h2>Sign-in cancelled</h2><p>You can close this tab and return to Berrione.</p></body></html>";
        let response = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        let _ = stream.write_all(response.as_bytes()).await;
        return Err(AuthError::OAuth(format!("Google returned error: {error}")));
    }

    if params.get("state").map(String::as_str) != Some(expected_state) {
        return Err(AuthError::OAuth("OAuth state mismatch".to_string()));
    }

    let code = params
        .get("code")
        .cloned()
        .ok_or_else(|| AuthError::OAuth("Missing authorization code".to_string()))?;

    let body = "<html><body style='font-family:sans-serif;padding:40px'><h2>Google Drive connected!</h2><p>You can safely close this tab and return to Berrione.</p></body></html>";
    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;

    Ok(code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_challenge_matches_sha256_of_verifier() {
        let (verifier, challenge) = generate_pkce_pair();
        assert!(!verifier.is_empty());
        let expected = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        assert_eq!(challenge, expected);
    }
}
