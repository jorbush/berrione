use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Origin of a discovered file.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SourceKind {
    Local,
    Usb {
        volume_name: String,
        mount_point: PathBuf,
    },
    GoogleDrive {
        account_email: String,
    },
}

impl SourceKind {
    pub fn label(&self) -> &'static str {
        match self {
            Self::Local => "Computer",
            Self::Usb { .. } => "USB Drive",
            Self::GoogleDrive { .. } => "Google Drive",
        }
    }

    pub fn is_remote(&self) -> bool {
        matches!(self, Self::GoogleDrive { .. })
    }
}

/// Information about a mounted disk or removable USB volume.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VolumeInfo {
    pub id: String,
    pub name: String,
    pub mount_point: PathBuf,
    pub file_system: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub is_removable: bool,
    pub is_external: bool,
}

/// A folder or volume root configured by the user for scanning.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanRoot {
    pub path: PathBuf,
    pub source: SourceKind,
}

/// Configuration for a multi-source duplicate scan.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanConfig {
    pub roots: Vec<ScanRoot>,
    #[serde(default)]
    pub include_gdrive: bool,
    #[serde(default = "default_min_size_bytes")]
    pub min_size_bytes: u64,
    #[serde(default)]
    pub include_hidden: bool,
    #[serde(default)]
    pub follow_symlinks: bool,
    #[serde(default)]
    pub exclude_globs: Vec<String>,
}

const fn default_min_size_bytes() -> u64 {
    1
}

impl Default for ScanConfig {
    fn default() -> Self {
        Self {
            roots: Vec::new(),
            include_gdrive: false,
            min_size_bytes: default_min_size_bytes(),
            include_hidden: false,
            follow_symlinks: false,
            exclude_globs: vec![
                "**/.git/**".to_string(),
                "**/node_modules/**".to_string(),
                "**/target/**".to_string(),
                "**/.DS_Store".to_string(),
                "**/Thumbs.db".to_string(),
            ],
        }
    }
}

/// Metadata for an individual file discovered in any source.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileEntry {
    pub id: String,
    pub name: String,
    pub display_path: String,
    pub local_path: Option<PathBuf>,
    pub drive_file_id: Option<String>,
    pub size: u64,
    pub modified_at: Option<DateTime<Utc>>,
    pub source: SourceKind,
    pub remote_sha256: Option<String>,
    pub remote_md5: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inode_key: Option<(u64, u64)>,
}

/// Hash algorithm used to confirm exact byte equality for a duplicate group.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HashAlgorithm {
    Blake3,
    Sha256,
    Md5,
}

/// A cluster of two or more exact-duplicate files.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub group_id: String,
    pub hash_algorithm: HashAlgorithm,
    pub hash_hex: String,
    pub file_size: u64,
    pub reclaimable_bytes: u64,
    pub files: Vec<FileEntry>,
}

/// Non-fatal issue encountered while scanning (e.g. unreadable directory).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanWarning {
    pub path: String,
    pub message: String,
}

/// Lifecycle phase of an active scan.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScanPhase {
    Discovering,
    GroupingBySize,
    PartialHashing,
    FullHashing,
    Completed,
    Cancelled,
}

/// Live progress event emitted during a scan.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanProgress {
    pub phase: ScanPhase,
    pub files_discovered: u64,
    pub files_hashed: u64,
    pub files_to_hash: u64,
    pub bytes_hashed: u64,
    pub current_item: Option<String>,
}

/// Final summary returned when a scan completes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanReport {
    pub total_files_scanned: u64,
    pub total_bytes_scanned: u64,
    pub duplicate_group_count: usize,
    pub duplicate_file_count: usize,
    pub total_reclaimable_bytes: u64,
    pub duration_ms: u64,
    pub groups: Vec<DuplicateGroup>,
    pub warnings: Vec<ScanWarning>,
}

/// Automated rule for selecting redundant duplicates while keeping at least one copy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SelectionStrategy {
    KeepNewest,
    KeepOldest,
    PreferLocalOverUsb,
    PreferLocalOverDrive,
    PreferLocalOverAll,
    KeepShortestPath,
}

/// Deletion mode for duplicate cleanup.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeleteMode {
    Trash,
    Permanent,
}

/// Request to delete a selected set of duplicate files.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeleteRequest {
    pub groups: Vec<DuplicateGroup>,
    pub selected_file_ids: Vec<String>,
    pub mode: DeleteMode,
    #[serde(default)]
    pub allow_delete_all: bool,
}

/// Per-file outcome of a cleanup operation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeleteItemOutcome {
    pub file_id: String,
    pub display_path: String,
    pub source: SourceKind,
    pub freed_bytes: u64,
    pub success: bool,
    pub error: Option<String>,
}

/// Aggregate report of a cleanup operation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeleteReport {
    pub mode: DeleteMode,
    pub deleted_count: usize,
    pub failed_count: usize,
    pub total_freed_bytes: u64,
    pub outcomes: Vec<DeleteItemOutcome>,
}
