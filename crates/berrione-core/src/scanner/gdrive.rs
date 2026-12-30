use crate::error::{CoreError, Result};
use crate::model::{FileEntry, ScanWarning, SourceKind};
use chrono::{DateTime, Utc};
use reqwest::StatusCode;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::time::Duration;
use tokio_util::sync::CancellationToken;
use tracing::debug;

pub const DEFAULT_GOOGLE_API_BASE_URL: &str = "https://www.googleapis.com";
const FOLDER_MIME_TYPE: &str = "application/vnd.google-apps.folder";

/// Configuration for the Google Drive API v3 client.
#[derive(Debug, Clone)]
pub struct DriveClientConfig {
    pub base_url: String,
    pub access_token: String,
    pub account_email: String,
    pub max_retries: u32,
}

impl DriveClientConfig {
    pub fn new(access_token: impl Into<String>, account_email: impl Into<String>) -> Self {
        Self {
            base_url: DEFAULT_GOOGLE_API_BASE_URL.to_string(),
            access_token: access_token.into(),
            account_email: account_email.into(),
            max_retries: 3,
        }
    }

    #[must_use]
    pub fn with_base_url(mut self, base_url: impl Into<String>) -> Self {
        self.base_url = base_url.into().trim_end_matches('/').to_string();
        self
    }
}

/// Async Google Drive API v3 client with pagination, retry backoff, and safe trashing.
#[derive(Debug, Clone)]
pub struct GoogleDriveClient {
    http: reqwest::Client,
    config: DriveClientConfig,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveFilesListResponse {
    next_page_token: Option<String>,
    #[serde(default)]
    files: Vec<DriveFileMetadata>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveFileMetadata {
    id: String,
    name: String,
    size: Option<String>,
    md5_checksum: Option<String>,
    sha256_checksum: Option<String>,
    modified_time: Option<DateTime<Utc>>,
    #[serde(default)]
    parents: Vec<String>,
    mime_type: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DriveAboutResponse {
    user: Option<DriveUser>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveUser {
    email_address: Option<String>,
}

#[derive(Debug, Clone)]
struct FolderNode {
    name: String,
    parent: Option<String>,
}

impl GoogleDriveClient {
    pub fn new(config: DriveClientConfig) -> Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()?;
        Ok(Self { http, config })
    }

    pub fn account_email(&self) -> &str {
        &self.config.account_email
    }

    /// Fetches the authenticated Google account email from `/drive/v3/about`.
    pub async fn fetch_user_email(&self) -> Result<String> {
        let url = format!(
            "{}/drive/v3/about?fields=user(emailAddress)",
            self.config.base_url
        );
        let resp = self
            .send_with_retry(&CancellationToken::new(), || {
                self.http.get(&url).bearer_auth(&self.config.access_token)
            })
            .await?;
        let parsed: DriveAboutResponse = resp.json().await?;
        Ok(parsed
            .user
            .and_then(|u| u.email_address)
            .unwrap_or_else(|| "google-drive-user".to_string()))
    }

    /// Lists all non-trashed binary files in Google Drive with full folder paths and native checksums.
    #[allow(clippy::too_many_lines)]
    pub async fn list_files<F>(
        &self,
        min_size_bytes: u64,
        cancel: &CancellationToken,
        mut on_discovered: F,
    ) -> Result<(Vec<FileEntry>, Vec<ScanWarning>)>
    where
        F: FnMut(&str),
    {
        let mut warnings = Vec::new();
        let folders = match self.fetch_folder_map(cancel).await {
            Ok(map) => map,
            Err(CoreError::Cancelled) => return Err(CoreError::Cancelled),
            Err(err) => {
                warnings.push(ScanWarning {
                    path: "Google Drive".to_string(),
                    message: format!("Could not resolve Drive folder hierarchy: {err}"),
                });
                HashMap::new()
            }
        };

        let mut entries = Vec::new();
        let mut page_token: Option<String> = None;

        loop {
            if cancel.is_cancelled() {
                return Err(CoreError::Cancelled);
            }

            let mut url = url::Url::parse(&format!("{}/drive/v3/files", self.config.base_url))?;
            {
                let mut pairs = url.query_pairs_mut();
                pairs.append_pair(
                    "q",
                    "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
                );
                pairs.append_pair(
                    "fields",
                    "nextPageToken,files(id,name,size,md5Checksum,sha256Checksum,modifiedTime,parents,mimeType)",
                );
                pairs.append_pair("pageSize", "1000");
                pairs.append_pair("supportsAllDrives", "true");
                pairs.append_pair("includeItemsFromAllDrives", "true");
                if let Some(ref token) = page_token {
                    pairs.append_pair("pageToken", token);
                }
            }

            let url_str = url.to_string();
            let resp = self
                .send_with_retry(cancel, || {
                    self.http
                        .get(&url_str)
                        .bearer_auth(&self.config.access_token)
                })
                .await?;

            let page: DriveFilesListResponse = resp.json().await?;
            for item in page.files {
                if cancel.is_cancelled() {
                    return Err(CoreError::Cancelled);
                }

                // Skip Google Workspace virtual documents (Docs/Sheets/Slides) that have no binary size or checksum.
                let Some(size_str) = item.size else {
                    debug!(
                        name = %item.name,
                        mime = ?item.mime_type,
                        "Skipping Google Workspace virtual document without binary size"
                    );
                    continue;
                };

                let Ok(size) = size_str.parse::<u64>() else {
                    warnings.push(ScanWarning {
                        path: format!("Google Drive/{}", item.name),
                        message: format!("Invalid file size returned by Drive API: '{size_str}'"),
                    });
                    continue;
                };

                if size < min_size_bytes {
                    continue;
                }

                if item.sha256_checksum.is_none() && item.md5_checksum.is_none() {
                    warnings.push(ScanWarning {
                        path: format!("Google Drive/{}", item.name),
                        message: "Skipped Drive file with no sha256Checksum or md5Checksum"
                            .to_string(),
                    });
                    continue;
                }

                let display_path = build_drive_path(&item.name, &item.parents, &folders);
                on_discovered(&display_path);

                entries.push(FileEntry {
                    id: format!("gdrive:{}", item.id),
                    name: item.name,
                    display_path,
                    local_path: None,
                    drive_file_id: Some(item.id),
                    size,
                    modified_at: item.modified_time,
                    source: SourceKind::GoogleDrive {
                        account_email: self.config.account_email.clone(),
                    },
                    remote_sha256: item.sha256_checksum.map(|s| s.to_ascii_lowercase()),
                    remote_md5: item.md5_checksum.map(|s| s.to_ascii_lowercase()),
                    inode_key: None,
                });
            }

            if let Some(next) = page.next_page_token.filter(|t| !t.is_empty()) {
                page_token = Some(next);
            } else {
                break;
            }
        }

        Ok((entries, warnings))
    }

    async fn fetch_folder_map(
        &self,
        cancel: &CancellationToken,
    ) -> Result<HashMap<String, FolderNode>> {
        let mut folders = HashMap::new();
        let mut page_token: Option<String> = None;

        loop {
            if cancel.is_cancelled() {
                return Err(CoreError::Cancelled);
            }

            let mut url = url::Url::parse(&format!("{}/drive/v3/files", self.config.base_url))?;
            {
                let mut pairs = url.query_pairs_mut();
                pairs.append_pair(
                    "q",
                    &format!("trashed = false and mimeType = '{FOLDER_MIME_TYPE}'"),
                );
                pairs.append_pair("fields", "nextPageToken,files(id,name,parents)");
                pairs.append_pair("pageSize", "1000");
                if let Some(ref token) = page_token {
                    pairs.append_pair("pageToken", token);
                }
            }

            let url_str = url.to_string();
            let resp = self
                .send_with_retry(cancel, || {
                    self.http
                        .get(&url_str)
                        .bearer_auth(&self.config.access_token)
                })
                .await?;
            let page: DriveFilesListResponse = resp.json().await?;

            for folder in page.files {
                folders.insert(
                    folder.id,
                    FolderNode {
                        name: folder.name,
                        parent: folder.parents.into_iter().next(),
                    },
                );
            }

            if let Some(next) = page.next_page_token.filter(|t| !t.is_empty()) {
                page_token = Some(next);
            } else {
                break;
            }
        }

        Ok(folders)
    }

    /// Moves a Google Drive file to the Drive Trash (`PATCH /drive/v3/files/{id}`).
    pub async fn trash_file(&self, file_id: &str) -> Result<()> {
        let url = format!("{}/drive/v3/files/{file_id}", self.config.base_url);
        let body = serde_json::json!({ "trashed": true });
        self.send_with_retry(&CancellationToken::new(), || {
            self.http
                .patch(&url)
                .bearer_auth(&self.config.access_token)
                .json(&body)
        })
        .await?;
        Ok(())
    }

    /// Permanently deletes a Google Drive file (`DELETE /drive/v3/files/{id}`).
    pub async fn delete_file_permanently(&self, file_id: &str) -> Result<()> {
        let url = format!("{}/drive/v3/files/{file_id}", self.config.base_url);
        self.send_with_retry(&CancellationToken::new(), || {
            self.http
                .delete(&url)
                .bearer_auth(&self.config.access_token)
        })
        .await?;
        Ok(())
    }

    async fn send_with_retry<F>(
        &self,
        cancel: &CancellationToken,
        make_request: F,
    ) -> Result<reqwest::Response>
    where
        F: Fn() -> reqwest::RequestBuilder,
    {
        let mut attempt = 0u32;
        loop {
            if cancel.is_cancelled() {
                return Err(CoreError::Cancelled);
            }

            let response = make_request().send().await?;
            let status = response.status();

            if status.is_success() {
                return Ok(response);
            }

            let retryable = status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error();
            if retryable && attempt < self.config.max_retries {
                attempt += 1;
                let delay_ms = 100u64.saturating_mul(1u64 << attempt.min(6));
                tokio::select! {
                    () = cancel.cancelled() => return Err(CoreError::Cancelled),
                    () = tokio::time::sleep(Duration::from_millis(delay_ms)) => {}
                }
                continue;
            }

            let message = response.text().await.unwrap_or_else(|_| status.to_string());
            return Err(CoreError::DriveApi {
                status: status.as_u16(),
                message,
            });
        }
    }
}

fn build_drive_path(
    name: &str,
    parents: &[String],
    folders: &HashMap<String, FolderNode>,
) -> String {
    let mut segments = vec![name.to_string()];
    let mut visited = HashSet::new();
    let mut cursor = parents.first().cloned();

    while let Some(folder_id) = cursor.take() {
        if !visited.insert(folder_id.clone()) {
            break;
        }
        if let Some(node) = folders.get(&folder_id) {
            segments.push(node.name.clone());
            cursor.clone_from(&node.parent);
        } else {
            break;
        }
    }

    segments.push("My Drive".to_string());
    segments.reverse();
    segments.join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_nested_drive_path_safely() {
        let mut folders = HashMap::new();
        folders.insert(
            "f1".to_string(),
            FolderNode {
                name: "Photos".to_string(),
                parent: None,
            },
        );
        folders.insert(
            "f2".to_string(),
            FolderNode {
                name: "2026".to_string(),
                parent: Some("f1".to_string()),
            },
        );

        let path = build_drive_path("trip.jpg", &["f2".to_string()], &folders);
        assert_eq!(path, "My Drive/Photos/2026/trip.jpg");
    }

    #[test]
    fn breaks_cycles_in_folder_graph() {
        let mut folders = HashMap::new();
        folders.insert(
            "a".to_string(),
            FolderNode {
                name: "A".to_string(),
                parent: Some("b".to_string()),
            },
        );
        folders.insert(
            "b".to_string(),
            FolderNode {
                name: "B".to_string(),
                parent: Some("a".to_string()),
            },
        );

        let path = build_drive_path("doc.pdf", &["a".to_string()], &folders);
        assert_eq!(path, "My Drive/B/A/doc.pdf");
    }
}
