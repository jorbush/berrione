#![allow(clippy::needless_pass_by_value)]

use crate::auth::{DriveAuthStatus, delete_tokens_from_keychain, run_oauth_pkce_flow};
use crate::state::AppState;
use berrione_core::{
    CoreError, DeleteReport, DeleteRequest, DuplicateGroup, ScanConfig, ScanOrchestrator,
    ScanReport, SelectionStrategy, VolumeInfo, apply_selection_strategy,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;
use tokio_util::sync::CancellationToken;

pub const SCAN_PROGRESS_EVENT: &str = "scan-progress";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiError {
    pub code: String,
    pub message: String,
}

impl From<CoreError> for ApiError {
    fn from(err: CoreError) -> Self {
        let code = match &err {
            CoreError::Cancelled => "CANCELLED",
            CoreError::AuthRequired => "AUTH_REQUIRED",
            CoreError::DeleteAllGuardrail { .. } => "DELETE_ALL_GUARDRAIL",
            CoreError::InvalidGlob { .. } => "INVALID_GLOB",
            CoreError::InvalidConfig(_) => "INVALID_CONFIG",
            CoreError::DriveApi { .. } => "DRIVE_API",
            CoreError::TrashFailed { .. } => "TRASH_FAILED",
            CoreError::Io(_) | CoreError::IoPath { .. } => "IO_ERROR",
            CoreError::Http(_) | CoreError::Url(_) => "NETWORK_ERROR",
        };
        Self {
            code: code.to_string(),
            message: err.to_string(),
        }
    }
}

#[tauri::command]
pub fn list_volumes(state: State<'_, AppState>) -> Vec<VolumeInfo> {
    state.volume_provider.list_volumes()
}

#[tauri::command]
pub async fn start_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ScanConfig,
) -> Result<ScanReport, ApiError> {
    let cancel = CancellationToken::new();
    {
        let mut active = state.active_cancel.lock().await;
        if let Some(prev) = active.take() {
            prev.cancel();
        }
        *active = Some(cancel.clone());
    }

    let drive_client = if config.include_gdrive {
        state.drive_client().await.map_err(|message| ApiError {
            code: "AUTH_ERROR".to_string(),
            message,
        })?
    } else {
        None
    };

    let app_clone = app.clone();
    let result = ScanOrchestrator::new()
        .run_scan(config, drive_client, cancel, move |progress| {
            let _ = app_clone.emit(SCAN_PROGRESS_EVENT, progress);
        })
        .await;

    let mut active = state.active_cancel.lock().await;
    *active = None;

    result.map_err(ApiError::from)
}

#[tauri::command]
pub async fn cancel_scan(state: State<'_, AppState>) -> Result<(), ApiError> {
    let active = state.active_cancel.lock().await;
    if let Some(ref token) = *active {
        token.cancel();
    }
    Ok(())
}

#[tauri::command]
pub fn smart_select(groups: Vec<DuplicateGroup>, strategy: SelectionStrategy) -> Vec<String> {
    apply_selection_strategy(&groups, strategy)
}

#[tauri::command]
pub async fn delete_duplicates(
    state: State<'_, AppState>,
    request: DeleteRequest,
) -> Result<DeleteReport, ApiError> {
    let needs_drive = request.groups.iter().any(|g| {
        g.files
            .iter()
            .any(|f| f.drive_file_id.is_some() && request.selected_file_ids.contains(&f.id))
    });

    let drive_client = if needs_drive {
        state.drive_client().await.map_err(|message| ApiError {
            code: "AUTH_ERROR".to_string(),
            message,
        })?
    } else {
        None
    };

    state
        .cleanup_executor
        .execute(&request, drive_client)
        .await
        .map_err(ApiError::from)
}

#[tauri::command]
pub fn reveal_in_file_manager(app: AppHandle, path: String) -> Result<(), ApiError> {
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|err| ApiError {
            code: "OPENER_ERROR".to_string(),
            message: err.to_string(),
        })
}

#[tauri::command]
pub async fn gdrive_status(state: State<'_, AppState>) -> Result<DriveAuthStatus, ApiError> {
    Ok(state.drive_status().await)
}

#[tauri::command]
pub async fn gdrive_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<DriveAuthStatus, ApiError> {
    let resolved_client_id = client_id
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("BERRIONE_GDRIVE_CLIENT_ID").ok())
        .ok_or_else(|| ApiError {
            code: "INVALID_CONFIG".to_string(),
            message:
                "Provide a Google Cloud OAuth Desktop Client ID or set BERRIONE_GDRIVE_CLIENT_ID"
                    .to_string(),
        })?;

    let resolved_secret = client_secret
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("BERRIONE_GDRIVE_CLIENT_SECRET").ok());

    let app_handle = app.clone();
    let tokens = run_oauth_pkce_flow(resolved_client_id, resolved_secret, move |url| {
        app_handle
            .opener()
            .open_url(url, None::<&str>)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|err| ApiError {
        code: "AUTH_ERROR".to_string(),
        message: err.to_string(),
    })?;

    {
        let mut guard = state.drive_tokens.lock().await;
        *guard = Some(tokens);
    }

    Ok(state.drive_status().await)
}

#[tauri::command]
pub async fn gdrive_disconnect(state: State<'_, AppState>) -> Result<DriveAuthStatus, ApiError> {
    {
        let mut guard = state.drive_tokens.lock().await;
        *guard = None;
    }
    delete_tokens_from_keychain().map_err(|err| ApiError {
        code: "KEYCHAIN_ERROR".to_string(),
        message: err.to_string(),
    })?;
    Ok(state.drive_status().await)
}
