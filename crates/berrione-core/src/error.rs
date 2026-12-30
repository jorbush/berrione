use std::path::PathBuf;
use thiserror::Error;

pub type Result<T> = std::result::Result<T, CoreError>;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("I/O error on '{path}': {source}")]
    IoPath {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Invalid exclude glob pattern '{pattern}': {message}")]
    InvalidGlob { pattern: String, message: String },

    #[error("Scan was cancelled")]
    Cancelled,

    #[error("Google Drive authentication is required")]
    AuthRequired,

    #[error("Google Drive API error (status {status}): {message}")]
    DriveApi { status: u16, message: String },

    #[error("HTTP transport error: {0}")]
    Http(#[from] reqwest::Error),

    #[error("URL parse error: {0}")]
    Url(#[from] url::ParseError),

    #[error(
        "Safety guardrail blocked deleting all {count} copies in duplicate group '{group_id}'; \
         keep at least one copy or set allow_delete_all=true"
    )]
    DeleteAllGuardrail { group_id: String, count: usize },

    #[error("Trash operation failed for '{target}': {message}")]
    TrashFailed { target: String, message: String },

    #[error("Invalid scan configuration: {0}")]
    InvalidConfig(String),
}
