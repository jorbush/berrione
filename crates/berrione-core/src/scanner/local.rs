use crate::error::{CoreError, Result};
use crate::model::{FileEntry, ScanConfig, ScanRoot, ScanWarning};
use chrono::{DateTime, Utc};
use globset::{Glob, GlobSet, GlobSetBuilder};
use std::path::Path;
use tokio_util::sync::CancellationToken;
use walkdir::{DirEntry, WalkDir};

/// Compiles user-supplied glob patterns into a fast `GlobSet`.
pub fn build_exclude_matcher(patterns: &[String]) -> Result<GlobSet> {
    let mut builder = GlobSetBuilder::new();
    for pattern in patterns {
        let trimmed = pattern.trim();
        if trimmed.is_empty() {
            continue;
        }
        let glob = Glob::new(trimmed).map_err(|err| CoreError::InvalidGlob {
            pattern: trimmed.to_string(),
            message: err.to_string(),
        })?;
        builder.add(glob);
    }
    builder.build().map_err(|err| CoreError::InvalidGlob {
        pattern: patterns.join(", "),
        message: err.to_string(),
    })
}

fn is_hidden_entry(entry: &DirEntry) -> bool {
    if entry.depth() == 0 {
        return false;
    }
    entry
        .file_name()
        .to_str()
        .is_some_and(|name| name.starts_with('.'))
}

#[cfg(unix)]
#[allow(clippy::unnecessary_wraps)]
fn extract_inode_key(meta: &std::fs::Metadata) -> Option<(u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    Some((meta.dev(), meta.ino()))
}

#[cfg(not(unix))]
fn extract_inode_key(_meta: &std::fs::Metadata) -> Option<(u64, u64)> {
    None
}

fn make_local_file_id(path: &Path) -> String {
    let normalized = path.to_string_lossy();
    let digest = blake3::hash(normalized.as_bytes()).to_hex();
    format!("local:{}", &digest[..24])
}

/// Walks a local or USB root directory and returns discovered `FileEntry` records and warnings.
pub fn scan_local_root<F>(
    root: &ScanRoot,
    config: &ScanConfig,
    excludes: &GlobSet,
    cancel: &CancellationToken,
    mut on_discovered: F,
) -> Result<(Vec<FileEntry>, Vec<ScanWarning>)>
where
    F: FnMut(&Path),
{
    let mut entries = Vec::new();
    let mut warnings = Vec::new();

    if !root.path.exists() {
        warnings.push(ScanWarning {
            path: root.path.to_string_lossy().to_string(),
            message: "Scan root does not exist or was disconnected".to_string(),
        });
        return Ok((entries, warnings));
    }

    let walker = WalkDir::new(&root.path)
        .follow_links(config.follow_symlinks)
        .into_iter()
        .filter_entry(|entry| {
            if !config.include_hidden && is_hidden_entry(entry) {
                return false;
            }
            if entry.depth() > 0 && excludes.is_match(entry.path()) {
                return false;
            }
            true
        });

    for item in walker {
        if cancel.is_cancelled() {
            return Err(CoreError::Cancelled);
        }

        let dir_entry = match item {
            Ok(entry) => entry,
            Err(err) => {
                let path = err.path().map_or_else(
                    || root.path.to_string_lossy().to_string(),
                    |p| p.to_string_lossy().to_string(),
                );
                warnings.push(ScanWarning {
                    path,
                    message: err.to_string(),
                });
                continue;
            }
        };

        let file_type = dir_entry.file_type();
        if !file_type.is_file() {
            continue;
        }

        let path = dir_entry.path();
        if excludes.is_match(path) {
            continue;
        }

        let meta = match dir_entry.metadata() {
            Ok(m) => m,
            Err(err) => {
                warnings.push(ScanWarning {
                    path: path.to_string_lossy().to_string(),
                    message: err.to_string(),
                });
                continue;
            }
        };

        let size = meta.len();
        if size < config.min_size_bytes {
            continue;
        }

        let modified_at = meta.modified().ok().map(DateTime::<Utc>::from);
        let canonical_or_orig = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        let display_path = path.to_string_lossy().to_string();
        let name = path
            .file_name()
            .map_or_else(|| display_path.clone(), |n| n.to_string_lossy().to_string());

        on_discovered(path);

        entries.push(FileEntry {
            id: make_local_file_id(&canonical_or_orig),
            name,
            display_path,
            local_path: Some(path.to_path_buf()),
            drive_file_id: None,
            size,
            modified_at,
            source: root.source.clone(),
            remote_sha256: None,
            remote_md5: None,
            inode_key: extract_inode_key(&meta),
        });
    }

    Ok((entries, warnings))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::SourceKind;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn scans_files_respecting_hidden_min_size_and_globs() {
        let dir = tempdir().expect("tempdir");
        fs::write(dir.path().join("keep.txt"), b"hello world").expect("write");
        fs::write(dir.path().join("empty.txt"), b"").expect("write");
        fs::write(dir.path().join(".hidden.txt"), b"secret").expect("write");
        fs::create_dir_all(dir.path().join("node_modules/pkg")).expect("mkdir");
        fs::write(dir.path().join("node_modules/pkg/a.js"), b"module").expect("write");

        let config = ScanConfig {
            min_size_bytes: 1,
            include_hidden: false,
            exclude_globs: vec!["**/node_modules/**".to_string()],
            ..ScanConfig::default()
        };
        let excludes = build_exclude_matcher(&config.exclude_globs).expect("globs");
        let root = ScanRoot {
            path: dir.path().to_path_buf(),
            source: SourceKind::Local,
        };

        let (entries, warnings) =
            scan_local_root(&root, &config, &excludes, &CancellationToken::new(), |_| {})
                .expect("scan");

        assert_eq!(warnings, Vec::new());
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].name, "keep.txt");
    }

    #[test]
    fn invalid_glob_returns_typed_error() {
        let err = build_exclude_matcher(&["[unclosed".to_string()]).unwrap_err();
        assert!(matches!(err, CoreError::InvalidGlob { .. }));
    }
}
