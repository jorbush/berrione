#![forbid(unsafe_code)]
#![cfg_attr(test, allow(clippy::unwrap_used, clippy::expect_used))]

pub mod dedup;
pub mod error;
pub mod hasher;
pub mod model;
pub mod scanner;
pub mod trash;
pub mod volumes;

pub use dedup::{DedupEngine, apply_selection_strategy};
pub use error::{CoreError, Result};
pub use model::{
    DeleteItemOutcome, DeleteMode, DeleteReport, DeleteRequest, DuplicateGroup, FileEntry,
    HashAlgorithm, ScanConfig, ScanPhase, ScanProgress, ScanReport, ScanRoot, ScanWarning,
    SelectionStrategy, SourceKind, VolumeInfo,
};
pub use scanner::ScanOrchestrator;
pub use scanner::gdrive::{DriveClientConfig, GoogleDriveClient};
pub use trash::{CleanupExecutor, TrashBackend};
pub use volumes::{SysinfoVolumeProvider, VolumeProvider};
