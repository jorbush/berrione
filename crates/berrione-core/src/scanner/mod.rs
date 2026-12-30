pub mod gdrive;
pub mod local;

use crate::dedup::DedupEngine;
use crate::error::{CoreError, Result};
use crate::model::{ScanConfig, ScanPhase, ScanProgress, ScanReport, ScanWarning};
use crate::scanner::gdrive::GoogleDriveClient;
use crate::scanner::local::{build_exclude_matcher, scan_local_root};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio_util::sync::CancellationToken;
use tracing::info;

/// Coordinates multi-source discovery (Computer, USB drives, Google Drive) and exact deduplication.
#[derive(Debug, Default)]
pub struct ScanOrchestrator;

impl ScanOrchestrator {
    pub fn new() -> Self {
        Self
    }

    /// Runs a full scan across all configured roots and optional Google Drive account.
    #[allow(clippy::too_many_lines)]
    pub async fn run_scan<F>(
        &self,
        config: ScanConfig,
        drive_client: Option<Arc<GoogleDriveClient>>,
        cancel: CancellationToken,
        on_progress: F,
    ) -> Result<ScanReport>
    where
        F: Fn(ScanProgress) + Send + Sync + 'static,
    {
        if config.roots.is_empty() && !config.include_gdrive {
            return Err(CoreError::InvalidConfig(
                "Select at least one local folder, USB drive, or Google Drive source".to_string(),
            ));
        }

        if config.include_gdrive && drive_client.is_none() {
            return Err(CoreError::AuthRequired);
        }

        let started = Instant::now();
        let excludes = build_exclude_matcher(&config.exclude_globs)?;
        let progress_cb = Arc::new(on_progress);

        let mut all_entries = Vec::new();
        let mut all_warnings: Vec<ScanWarning> = Vec::new();
        let mut discovered_count = 0u64;
        let mut last_emit = Instant::now()
            .checked_sub(Duration::from_secs(1))
            .unwrap_or_else(Instant::now);

        progress_cb(ScanProgress {
            phase: ScanPhase::Discovering,
            files_discovered: 0,
            files_hashed: 0,
            files_to_hash: 0,
            bytes_hashed: 0,
            current_item: Some("Starting discovery...".to_string()),
        });

        // 1. Scan local computer & USB roots (on blocking threadpool to avoid starving Tokio).
        for root in &config.roots {
            if cancel.is_cancelled() {
                return Err(CoreError::Cancelled);
            }

            let root_clone = root.clone();
            let config_clone = config.clone();
            let excludes_clone = excludes.clone();
            let cancel_clone = cancel.clone();
            let cb_clone = Arc::clone(&progress_cb);
            let base_count = discovered_count;

            let (entries, warnings) = tokio::task::spawn_blocking(move || {
                let mut local_count = 0u64;
                let mut local_last_emit = Instant::now()
                    .checked_sub(Duration::from_secs(1))
                    .unwrap_or_else(Instant::now);

                scan_local_root(
                    &root_clone,
                    &config_clone,
                    &excludes_clone,
                    &cancel_clone,
                    |path| {
                        local_count += 1;
                        if local_last_emit.elapsed() >= Duration::from_millis(75) {
                            local_last_emit = Instant::now();
                            cb_clone(ScanProgress {
                                phase: ScanPhase::Discovering,
                                files_discovered: base_count + local_count,
                                files_hashed: 0,
                                files_to_hash: 0,
                                bytes_hashed: 0,
                                current_item: Some(path.to_string_lossy().to_string()),
                            });
                        }
                    },
                )
            })
            .await
            .map_err(|err| CoreError::InvalidConfig(format!("Scanner task failed: {err}")))??;

            discovered_count += entries.len() as u64;
            all_entries.extend(entries);
            all_warnings.extend(warnings);
        }

        // 2. Scan Google Drive if enabled.
        if config.include_gdrive
            && let Some(client) = drive_client
        {
            let cb_ref = Arc::clone(&progress_cb);
            let (drive_entries, drive_warnings) = client
                .list_files(config.min_size_bytes, &cancel, |display_path| {
                    discovered_count += 1;
                    if last_emit.elapsed() >= Duration::from_millis(75) {
                        last_emit = Instant::now();
                        cb_ref(ScanProgress {
                            phase: ScanPhase::Discovering,
                            files_discovered: discovered_count,
                            files_hashed: 0,
                            files_to_hash: 0,
                            bytes_hashed: 0,
                            current_item: Some(display_path.to_string()),
                        });
                    }
                })
                .await?;

            all_entries.extend(drive_entries);
            all_warnings.extend(drive_warnings);
        }

        let total_files_scanned = all_entries.len() as u64;
        let total_bytes_scanned: u64 = all_entries.iter().map(|e| e.size).sum();

        info!(
            total_files_scanned,
            total_bytes_scanned, "Discovery complete; starting multi-stage deduplication"
        );

        // 3. Run multi-stage exact deduplication on blocking pool.
        let cb_dedup = Arc::clone(&progress_cb);
        let cancel_dedup = cancel.clone();
        let (groups, dedup_warnings) = tokio::task::spawn_blocking(move || {
            DedupEngine::find_duplicates(all_entries, &cancel_dedup, |prog| cb_dedup(prog))
        })
        .await
        .map_err(|err| CoreError::InvalidConfig(format!("Dedup task failed: {err}")))??;

        all_warnings.extend(dedup_warnings);

        let duplicate_group_count = groups.len();
        let duplicate_file_count: usize = groups.iter().map(|g| g.files.len()).sum();
        let total_reclaimable_bytes: u64 = groups.iter().map(|g| g.reclaimable_bytes).sum();
        let duration_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);

        progress_cb(ScanProgress {
            phase: ScanPhase::Completed,
            files_discovered: total_files_scanned,
            files_hashed: duplicate_file_count as u64,
            files_to_hash: duplicate_file_count as u64,
            bytes_hashed: total_bytes_scanned,
            current_item: None,
        });

        Ok(ScanReport {
            total_files_scanned,
            total_bytes_scanned,
            duplicate_group_count,
            duplicate_file_count,
            total_reclaimable_bytes,
            duration_ms,
            groups,
            warnings: all_warnings,
        })
    }
}
