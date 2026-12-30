use crate::error::{CoreError, Result};
use crate::model::{DeleteItemOutcome, DeleteMode, DeleteReport, DeleteRequest, FileEntry};
use crate::scanner::gdrive::GoogleDriveClient;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Arc;

/// Abstraction over OS trash so unit tests do not pollute the user's real OS Trash.
pub trait TrashBackend: Send + Sync {
    fn trash_path(&self, path: &Path) -> Result<()>;
}

/// Real OS Trash implementation backed by the `trash` crate (macOS/Windows/Linux).
#[derive(Debug, Default, Clone)]
pub struct SystemTrashBackend;

impl TrashBackend for SystemTrashBackend {
    fn trash_path(&self, path: &Path) -> Result<()> {
        trash::delete(path).map_err(|err| CoreError::TrashFailed {
            target: path.to_string_lossy().to_string(),
            message: err.to_string(),
        })
    }
}

/// Executes safe duplicate deletion with last-copy protection.
pub struct CleanupExecutor {
    trash_backend: Arc<dyn TrashBackend>,
}

impl std::fmt::Debug for CleanupExecutor {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("CleanupExecutor").finish_non_exhaustive()
    }
}

impl Default for CleanupExecutor {
    fn default() -> Self {
        Self::new(Arc::new(SystemTrashBackend))
    }
}

impl CleanupExecutor {
    pub fn new(trash_backend: Arc<dyn TrashBackend>) -> Self {
        Self { trash_backend }
    }

    /// Validates safety guardrails and deletes the selected duplicate files.
    pub async fn execute(
        &self,
        request: &DeleteRequest,
        drive_client: Option<Arc<GoogleDriveClient>>,
    ) -> Result<DeleteReport> {
        let selected_set: HashSet<&str> = request
            .selected_file_ids
            .iter()
            .map(String::as_str)
            .collect();

        // Safety guardrail: prevent accidentally deleting EVERY copy in any duplicate group.
        if !request.allow_delete_all {
            for group in &request.groups {
                let selected_in_group = group
                    .files
                    .iter()
                    .filter(|f| selected_set.contains(f.id.as_str()))
                    .count();
                if selected_in_group > 0 && selected_in_group == group.files.len() {
                    return Err(CoreError::DeleteAllGuardrail {
                        group_id: group.group_id.clone(),
                        count: group.files.len(),
                    });
                }
            }
        }

        // Index files by ID so we delete each selected file at most once in deterministic order.
        let mut by_id: HashMap<&str, &FileEntry> = HashMap::new();
        for group in &request.groups {
            for file in &group.files {
                by_id.insert(file.id.as_str(), file);
            }
        }

        let mut outcomes = Vec::new();
        let mut deleted_count = 0usize;
        let mut failed_count = 0usize;
        let mut total_freed_bytes = 0u64;
        let mut processed = HashSet::new();

        for file_id in &request.selected_file_ids {
            if !processed.insert(file_id.as_str()) {
                continue;
            }
            let Some(file) = by_id.get(file_id.as_str()) else {
                continue;
            };

            let result = self
                .delete_single(file, request.mode, drive_client.as_deref())
                .await;

            match result {
                Ok(()) => {
                    deleted_count += 1;
                    total_freed_bytes = total_freed_bytes.saturating_add(file.size);
                    outcomes.push(DeleteItemOutcome {
                        file_id: file.id.clone(),
                        display_path: file.display_path.clone(),
                        source: file.source.clone(),
                        freed_bytes: file.size,
                        success: true,
                        error: None,
                    });
                }
                Err(err) => {
                    failed_count += 1;
                    outcomes.push(DeleteItemOutcome {
                        file_id: file.id.clone(),
                        display_path: file.display_path.clone(),
                        source: file.source.clone(),
                        freed_bytes: 0,
                        success: false,
                        error: Some(err.to_string()),
                    });
                }
            }
        }

        Ok(DeleteReport {
            mode: request.mode,
            deleted_count,
            failed_count,
            total_freed_bytes,
            outcomes,
        })
    }

    async fn delete_single(
        &self,
        file: &FileEntry,
        mode: DeleteMode,
        drive_client: Option<&GoogleDriveClient>,
    ) -> Result<()> {
        if let Some(ref drive_id) = file.drive_file_id {
            let client = drive_client.ok_or(CoreError::AuthRequired)?;
            return match mode {
                DeleteMode::Trash => client.trash_file(drive_id).await,
                DeleteMode::Permanent => client.delete_file_permanently(drive_id).await,
            };
        }

        let Some(ref path) = file.local_path else {
            return Err(CoreError::TrashFailed {
                target: file.display_path.clone(),
                message: "Missing local path for non-remote file".to_string(),
            });
        };

        let path_buf = path.clone();
        let backend = Arc::clone(&self.trash_backend);

        tokio::task::spawn_blocking(move || match mode {
            DeleteMode::Trash => backend.trash_path(&path_buf),
            DeleteMode::Permanent => {
                std::fs::remove_file(&path_buf).map_err(|source| CoreError::IoPath {
                    path: path_buf,
                    source,
                })
            }
        })
        .await
        .map_err(|err| CoreError::TrashFailed {
            target: file.display_path.clone(),
            message: format!("Delete worker panicked: {err}"),
        })?
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{DuplicateGroup, HashAlgorithm, SourceKind};
    use std::sync::Mutex;
    use tempfile::tempdir;

    struct RecordingTrash {
        trashed: Mutex<Vec<String>>,
    }

    impl TrashBackend for RecordingTrash {
        fn trash_path(&self, path: &Path) -> Result<()> {
            std::fs::remove_file(path)?;
            self.trashed
                .lock()
                .expect("lock")
                .push(path.to_string_lossy().to_string());
            Ok(())
        }
    }

    #[tokio::test]
    async fn guardrail_blocks_deleting_all_copies() {
        let dir = tempdir().expect("tempdir");
        let p1 = dir.path().join("a.txt");
        let p2 = dir.path().join("b.txt");
        std::fs::write(&p1, b"dup").expect("write");
        std::fs::write(&p2, b"dup").expect("write");

        let group = DuplicateGroup {
            group_id: "g1".to_string(),
            hash_algorithm: HashAlgorithm::Blake3,
            hash_hex: "deadbeef".to_string(),
            file_size: 3,
            reclaimable_bytes: 3,
            files: vec![
                FileEntry {
                    id: "f1".to_string(),
                    name: "a.txt".to_string(),
                    display_path: p1.to_string_lossy().to_string(),
                    local_path: Some(p1.clone()),
                    drive_file_id: None,
                    size: 3,
                    modified_at: None,
                    source: SourceKind::Local,
                    remote_sha256: None,
                    remote_md5: None,
                    inode_key: None,
                },
                FileEntry {
                    id: "f2".to_string(),
                    name: "b.txt".to_string(),
                    display_path: p2.to_string_lossy().to_string(),
                    local_path: Some(p2.clone()),
                    drive_file_id: None,
                    size: 3,
                    modified_at: None,
                    source: SourceKind::Local,
                    remote_sha256: None,
                    remote_md5: None,
                    inode_key: None,
                },
            ],
        };

        let trash = Arc::new(RecordingTrash {
            trashed: Mutex::new(Vec::new()),
        });
        let exec = CleanupExecutor::new(trash);

        let err = exec
            .execute(
                &DeleteRequest {
                    groups: vec![group.clone()],
                    selected_file_ids: vec!["f1".to_string(), "f2".to_string()],
                    mode: DeleteMode::Trash,
                    allow_delete_all: false,
                },
                None,
            )
            .await
            .unwrap_err();

        assert!(matches!(err, CoreError::DeleteAllGuardrail { .. }));
        assert!(p1.exists() && p2.exists());

        // Deleting only one copy succeeds.
        let report = exec
            .execute(
                &DeleteRequest {
                    groups: vec![group],
                    selected_file_ids: vec!["f2".to_string()],
                    mode: DeleteMode::Trash,
                    allow_delete_all: false,
                },
                None,
            )
            .await
            .expect("delete single");

        assert_eq!(report.deleted_count, 1);
        assert_eq!(report.failed_count, 0);
        assert_eq!(report.total_freed_bytes, 3);
        assert!(p1.exists());
        assert!(!p2.exists());
    }
}
