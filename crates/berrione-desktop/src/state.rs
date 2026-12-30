use crate::auth::{
    DriveAuthStatus, StoredDriveTokens, load_tokens_from_keychain, refresh_if_needed,
};
use berrione_core::{
    CleanupExecutor, DriveClientConfig, GoogleDriveClient, SysinfoVolumeProvider, VolumeProvider,
};
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;

/// Shared application state managed by Tauri.
pub struct AppState {
    pub volume_provider: Arc<dyn VolumeProvider>,
    pub cleanup_executor: Arc<CleanupExecutor>,
    pub active_cancel: Mutex<Option<CancellationToken>>,
    pub drive_tokens: Mutex<Option<StoredDriveTokens>>,
}

impl std::fmt::Debug for AppState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppState").finish_non_exhaustive()
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

impl AppState {
    pub fn new() -> Self {
        let saved = load_tokens_from_keychain();
        Self {
            volume_provider: Arc::new(SysinfoVolumeProvider::new()),
            cleanup_executor: Arc::new(CleanupExecutor::default()),
            active_cancel: Mutex::new(None),
            drive_tokens: Mutex::new(saved),
        }
    }

    pub async fn drive_status(&self) -> DriveAuthStatus {
        let guard = self.drive_tokens.lock().await;
        DriveAuthStatus {
            connected: guard.is_some(),
            account_email: guard.as_ref().map(|t| t.account_email.clone()),
            has_env_client_id: std::env::var("BERRIONE_GDRIVE_CLIENT_ID")
                .is_ok_and(|v| !v.trim().is_empty()),
        }
    }

    pub async fn drive_client(&self) -> Result<Option<Arc<GoogleDriveClient>>, String> {
        let mut guard = self.drive_tokens.lock().await;
        let Some(ref tokens) = *guard else {
            return Ok(None);
        };

        let fresh = refresh_if_needed(tokens).await.map_err(|e| e.to_string())?;
        let client = GoogleDriveClient::new(DriveClientConfig::new(
            fresh.access_token.clone(),
            fresh.account_email.clone(),
        ))
        .map_err(|e| e.to_string())?;
        *guard = Some(fresh);
        Ok(Some(Arc::new(client)))
    }
}
