use crate::error::{CoreError, Result};
use crate::hasher::{full_blake3, full_md5, full_sha256, partial_blake3};
use crate::model::{
    DuplicateGroup, FileEntry, HashAlgorithm, ScanPhase, ScanProgress, ScanWarning,
    SelectionStrategy, SourceKind,
};
use rayon::prelude::*;
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio_util::sync::CancellationToken;

/// Multi-stage exact duplicate engine:
/// 1. Deduplicate overlapping scan entries & Unix same-inode hardlinks.
/// 2. Group by exact byte size (eliminates unique sizes with zero I/O).
/// 3. Stage 2 partial BLAKE3 (head 4 KiB + tail 4 KiB) for Local/USB-only groups.
/// 4. Stage 3 full BLAKE3 (Local/USB) or native SHA-256/MD5 cross-matching for Google Drive (zero downloads).
#[derive(Debug, Default)]
pub struct DedupEngine;

impl DedupEngine {
    #[allow(clippy::too_many_lines)]
    pub fn find_duplicates<F>(
        entries: Vec<FileEntry>,
        cancel: &CancellationToken,
        on_progress: F,
    ) -> Result<(Vec<DuplicateGroup>, Vec<ScanWarning>)>
    where
        F: Fn(ScanProgress) + Sync,
    {
        if cancel.is_cancelled() {
            return Err(CoreError::Cancelled);
        }

        let total_discovered = entries.len() as u64;
        on_progress(ScanProgress {
            phase: ScanPhase::GroupingBySize,
            files_discovered: total_discovered,
            files_hashed: 0,
            files_to_hash: 0,
            bytes_hashed: 0,
            current_item: None,
        });

        // Deduplicate identical entry IDs and same-inode hardlinks on Unix.
        let mut seen_ids: HashSet<String> = HashSet::with_capacity(entries.len());
        let mut seen_inodes: HashSet<(u64, u64)> = HashSet::new();
        let mut by_size: HashMap<u64, Vec<FileEntry>> = HashMap::new();

        for entry in entries {
            if !seen_ids.insert(entry.id.clone()) {
                continue;
            }
            if let Some(inode) = entry.inode_key
                && !seen_inodes.insert(inode)
            {
                continue;
            }
            by_size.entry(entry.size).or_default().push(entry);
        }

        // Keep only size buckets with 2+ candidates.
        let mut local_only_buckets: Vec<(u64, Vec<FileEntry>)> = Vec::new();
        let mut remote_only_buckets: Vec<(u64, Vec<FileEntry>)> = Vec::new();
        let mut mixed_buckets: Vec<(u64, Vec<FileEntry>)> = Vec::new();

        for (size, bucket) in by_size {
            if bucket.len() < 2 {
                continue;
            }
            let has_local = bucket.iter().any(|f| !f.source.is_remote());
            let has_remote = bucket.iter().any(|f| f.source.is_remote());

            match (has_local, has_remote) {
                (true, false) => local_only_buckets.push((size, bucket)),
                (false, true) => remote_only_buckets.push((size, bucket)),
                (true, true) => mixed_buckets.push((size, bucket)),
                (false, false) => {}
            }
        }

        let warnings = Mutex::new(Vec::<ScanWarning>::new());
        let mut groups: Vec<DuplicateGroup> = Vec::new();

        // Stage 2: Partial BLAKE3 hashing on Local/USB-only size collisions.
        let partial_candidates: Vec<FileEntry> = local_only_buckets
            .into_iter()
            .flat_map(|(_, bucket)| bucket)
            .collect();
        let partial_total = partial_candidates.len() as u64;
        let partial_done = AtomicU64::new(0);

        if partial_total > 0 {
            on_progress(ScanProgress {
                phase: ScanPhase::PartialHashing,
                files_discovered: total_discovered,
                files_hashed: 0,
                files_to_hash: partial_total,
                bytes_hashed: 0,
                current_item: None,
            });
        }

        let partial_results: Result<Vec<Option<(u64, String, FileEntry)>>> = partial_candidates
            .into_par_iter()
            .map(|entry| {
                if cancel.is_cancelled() {
                    return Err(CoreError::Cancelled);
                }
                let Some(path) = entry.local_path.as_deref() else {
                    return Ok(None);
                };
                match partial_blake3(path, cancel) {
                    Ok(digest) => {
                        let done = partial_done.fetch_add(1, Ordering::Relaxed) + 1;
                        if done % 32 == 0 || done == partial_total {
                            on_progress(ScanProgress {
                                phase: ScanPhase::PartialHashing,
                                files_discovered: total_discovered,
                                files_hashed: done,
                                files_to_hash: partial_total,
                                bytes_hashed: 0,
                                current_item: Some(entry.display_path.clone()),
                            });
                        }
                        Ok(Some((entry.size, digest, entry)))
                    }
                    Err(CoreError::Cancelled) => Err(CoreError::Cancelled),
                    Err(err) => {
                        if let Ok(mut w) = warnings.lock() {
                            w.push(ScanWarning {
                                path: entry.display_path.clone(),
                                message: err.to_string(),
                            });
                        }
                        Ok(None)
                    }
                }
            })
            .collect();

        let mut by_partial: HashMap<(u64, String), Vec<FileEntry>> = HashMap::new();
        for item in partial_results?.into_iter().flatten() {
            by_partial.entry((item.0, item.1)).or_default().push(item.2);
        }

        let full_blake3_candidates: Vec<FileEntry> = by_partial
            .into_values()
            .filter(|bucket| bucket.len() >= 2)
            .flatten()
            .collect();

        let mixed_local_count: u64 = mixed_buckets
            .iter()
            .flat_map(|(_, b)| b.iter())
            .filter(|f| !f.source.is_remote())
            .count() as u64;
        let full_total = full_blake3_candidates.len() as u64 + mixed_local_count;
        let full_done = AtomicU64::new(0);
        let bytes_hashed = AtomicU64::new(0);

        if full_total > 0 {
            on_progress(ScanProgress {
                phase: ScanPhase::FullHashing,
                files_discovered: total_discovered,
                files_hashed: 0,
                files_to_hash: full_total,
                bytes_hashed: 0,
                current_item: None,
            });
        }

        // Stage 3A: Full BLAKE3 on Local/USB-only partial-hash collisions.
        let full_blake3_results: Result<Vec<Option<(String, FileEntry)>>> = full_blake3_candidates
            .into_par_iter()
            .map(|entry| {
                if cancel.is_cancelled() {
                    return Err(CoreError::Cancelled);
                }
                let Some(path) = entry.local_path.as_deref() else {
                    return Ok(None);
                };
                match full_blake3(path, cancel) {
                    Ok(digest) => {
                        let done = full_done.fetch_add(1, Ordering::Relaxed) + 1;
                        let hashed =
                            bytes_hashed.fetch_add(entry.size, Ordering::Relaxed) + entry.size;
                        on_progress(ScanProgress {
                            phase: ScanPhase::FullHashing,
                            files_discovered: total_discovered,
                            files_hashed: done,
                            files_to_hash: full_total,
                            bytes_hashed: hashed,
                            current_item: Some(entry.display_path.clone()),
                        });
                        Ok(Some((digest, entry)))
                    }
                    Err(CoreError::Cancelled) => Err(CoreError::Cancelled),
                    Err(err) => {
                        if let Ok(mut w) = warnings.lock() {
                            w.push(ScanWarning {
                                path: entry.display_path.clone(),
                                message: err.to_string(),
                            });
                        }
                        Ok(None)
                    }
                }
            })
            .collect();

        let mut blake3_groups: HashMap<String, Vec<FileEntry>> = HashMap::new();
        for (digest, entry) in full_blake3_results?.into_iter().flatten() {
            blake3_groups.entry(digest).or_default().push(entry);
        }
        for (digest, files) in blake3_groups {
            if let Some(group) = build_duplicate_group(HashAlgorithm::Blake3, digest, files) {
                groups.push(group);
            }
        }

        // Stage 3B: Remote-only (Google Drive ↔ Google Drive) using native checksums (zero downloads).
        for (_, bucket) in remote_only_buckets {
            if cancel.is_cancelled() {
                return Err(CoreError::Cancelled);
            }
            let use_sha256 = bucket.iter().all(|f| f.remote_sha256.is_some());
            let algo = if use_sha256 {
                HashAlgorithm::Sha256
            } else {
                HashAlgorithm::Md5
            };

            let mut by_remote_hash: HashMap<String, Vec<FileEntry>> = HashMap::new();
            for entry in bucket {
                let maybe_hash = if use_sha256 {
                    entry.remote_sha256.clone()
                } else {
                    entry.remote_md5.clone()
                };
                if let Some(h) = maybe_hash {
                    by_remote_hash.entry(h).or_default().push(entry);
                }
            }
            for (digest, files) in by_remote_hash {
                if let Some(group) = build_duplicate_group(algo, digest, files) {
                    groups.push(group);
                }
            }
        }

        // Stage 3C: Mixed cross-source groups (Local/USB ↔ Google Drive) with zero cloud downloads.
        for (_, bucket) in mixed_buckets {
            if cancel.is_cancelled() {
                return Err(CoreError::Cancelled);
            }
            let use_sha256 = bucket
                .iter()
                .filter(|f| f.source.is_remote())
                .all(|f| f.remote_sha256.is_some());
            let algo = if use_sha256 {
                HashAlgorithm::Sha256
            } else {
                HashAlgorithm::Md5
            };

            let hashed_entries: Result<Vec<Option<(String, FileEntry)>>> = bucket
                .into_par_iter()
                .map(|entry| {
                    if cancel.is_cancelled() {
                        return Err(CoreError::Cancelled);
                    }
                    if entry.source.is_remote() {
                        let hash = if use_sha256 {
                            entry.remote_sha256.clone()
                        } else {
                            entry.remote_md5.clone()
                        };
                        return Ok(hash.map(|h| (h, entry)));
                    }

                    let Some(path) = entry.local_path.as_deref() else {
                        return Ok(None);
                    };
                    let res = if use_sha256 {
                        full_sha256(path, cancel)
                    } else {
                        full_md5(path, cancel)
                    };
                    match res {
                        Ok(digest) => {
                            let done = full_done.fetch_add(1, Ordering::Relaxed) + 1;
                            let hashed =
                                bytes_hashed.fetch_add(entry.size, Ordering::Relaxed) + entry.size;
                            on_progress(ScanProgress {
                                phase: ScanPhase::FullHashing,
                                files_discovered: total_discovered,
                                files_hashed: done,
                                files_to_hash: full_total,
                                bytes_hashed: hashed,
                                current_item: Some(entry.display_path.clone()),
                            });
                            Ok(Some((digest, entry)))
                        }
                        Err(CoreError::Cancelled) => Err(CoreError::Cancelled),
                        Err(err) => {
                            if let Ok(mut w) = warnings.lock() {
                                w.push(ScanWarning {
                                    path: entry.display_path.clone(),
                                    message: err.to_string(),
                                });
                            }
                            Ok(None)
                        }
                    }
                })
                .collect();

            let mut by_cross_hash: HashMap<String, Vec<FileEntry>> = HashMap::new();
            for (digest, entry) in hashed_entries?.into_iter().flatten() {
                by_cross_hash.entry(digest).or_default().push(entry);
            }
            for (digest, files) in by_cross_hash {
                if let Some(group) = build_duplicate_group(algo, digest, files) {
                    groups.push(group);
                }
            }
        }

        // Largest reclaimable space first, deterministic tie-breaker on hash.
        groups.sort_by(|a, b| {
            b.reclaimable_bytes
                .cmp(&a.reclaimable_bytes)
                .then_with(|| a.hash_hex.cmp(&b.hash_hex))
        });

        let final_warnings = warnings.into_inner().unwrap_or_default();
        Ok((groups, final_warnings))
    }
}

fn source_rank_default(source: &SourceKind) -> u8 {
    match source {
        SourceKind::Local => 0,
        SourceKind::Usb { .. } => 1,
        SourceKind::GoogleDrive { .. } => 2,
    }
}

fn build_duplicate_group(
    hash_algorithm: HashAlgorithm,
    hash_hex: String,
    mut files: Vec<FileEntry>,
) -> Option<DuplicateGroup> {
    if files.len() < 2 {
        return None;
    }

    files.sort_by(|a, b| {
        source_rank_default(&a.source)
            .cmp(&source_rank_default(&b.source))
            .then_with(|| a.display_path.cmp(&b.display_path))
    });

    let file_size = files[0].size;
    let reclaimable_bytes = file_size.saturating_mul((files.len() - 1) as u64);
    let prefix = match hash_algorithm {
        HashAlgorithm::Blake3 => "b3",
        HashAlgorithm::Sha256 => "sha256",
        HashAlgorithm::Md5 => "md5",
    };
    let short_hash: String = hash_hex.chars().take(16).collect();
    let group_id = format!("grp:{prefix}:{short_hash}");

    Some(DuplicateGroup {
        group_id,
        hash_algorithm,
        hash_hex,
        file_size,
        reclaimable_bytes,
        files,
    })
}

/// Applies a smart selection rule across duplicate groups, returning the file IDs
/// recommended for removal while guaranteeing at least one copy is preserved per group.
pub fn apply_selection_strategy(
    groups: &[DuplicateGroup],
    strategy: SelectionStrategy,
) -> Vec<String> {
    let mut to_delete = Vec::new();

    for group in groups {
        if group.files.len() < 2 {
            continue;
        }

        let keeper_idx = select_keeper_index(&group.files, strategy);
        for (idx, file) in group.files.iter().enumerate() {
            if idx != keeper_idx {
                to_delete.push(file.id.clone());
            }
        }
    }

    to_delete
}

fn select_keeper_index(files: &[FileEntry], strategy: SelectionStrategy) -> usize {
    let mut best_idx = 0usize;

    for (idx, candidate) in files.iter().enumerate().skip(1) {
        let current = &files[best_idx];
        let candidate_is_better = match strategy {
            SelectionStrategy::KeepNewest => candidate.modified_at > current.modified_at,
            SelectionStrategy::KeepOldest => match (candidate.modified_at, current.modified_at) {
                (Some(c), Some(cur)) => c < cur,
                (Some(_), None) => true,
                _ => false,
            },
            SelectionStrategy::PreferLocalOverUsb => {
                let rank = |s: &SourceKind| match s {
                    SourceKind::Local => 0u8,
                    SourceKind::GoogleDrive { .. } => 1,
                    SourceKind::Usb { .. } => 2,
                };
                rank(&candidate.source) < rank(&current.source)
            }
            SelectionStrategy::PreferLocalOverDrive => {
                let rank = |s: &SourceKind| match s {
                    SourceKind::Local => 0u8,
                    SourceKind::Usb { .. } => 1,
                    SourceKind::GoogleDrive { .. } => 2,
                };
                rank(&candidate.source) < rank(&current.source)
            }
            SelectionStrategy::PreferLocalOverAll => {
                source_rank_default(&candidate.source) < source_rank_default(&current.source)
            }
            SelectionStrategy::KeepShortestPath => {
                candidate.display_path.len() < current.display_path.len()
            }
        };

        if candidate_is_better {
            best_idx = idx;
        }
    }

    best_idx
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{TimeZone, Utc};
    use std::path::PathBuf;

    fn make_entry(id: &str, path: &str, source: SourceKind, ts: i64) -> FileEntry {
        FileEntry {
            id: id.to_string(),
            name: "sample.bin".to_string(),
            display_path: path.to_string(),
            local_path: None,
            drive_file_id: None,
            size: 1024,
            modified_at: Utc.timestamp_opt(ts, 0).single(),
            source,
            remote_sha256: None,
            remote_md5: None,
            inode_key: None,
        }
    }

    #[test]
    fn smart_selection_always_keeps_one_copy() {
        let group = DuplicateGroup {
            group_id: "g1".to_string(),
            hash_algorithm: HashAlgorithm::Blake3,
            hash_hex: "abc".to_string(),
            file_size: 1024,
            reclaimable_bytes: 2048,
            files: vec![
                make_entry("local-old", "/Users/a/doc.pdf", SourceKind::Local, 100),
                make_entry(
                    "usb-mid",
                    "/Volumes/USB/doc.pdf",
                    SourceKind::Usb {
                        volume_name: "USB".to_string(),
                        mount_point: PathBuf::from("/Volumes/USB"),
                    },
                    200,
                ),
                make_entry(
                    "drive-new",
                    "My Drive/doc.pdf",
                    SourceKind::GoogleDrive {
                        account_email: "u@example.com".to_string(),
                    },
                    300,
                ),
            ],
        };

        let keep_newest =
            apply_selection_strategy(std::slice::from_ref(&group), SelectionStrategy::KeepNewest);
        assert_eq!(keep_newest, vec!["local-old", "usb-mid"]);

        let keep_oldest =
            apply_selection_strategy(std::slice::from_ref(&group), SelectionStrategy::KeepOldest);
        assert_eq!(keep_oldest, vec!["usb-mid", "drive-new"]);

        let prefer_local =
            apply_selection_strategy(&[group], SelectionStrategy::PreferLocalOverAll);
        assert_eq!(prefer_local, vec!["usb-mid", "drive-new"]);
    }
}
