//! Standalone HTTP/SSE bridge for Playwright E2E testing.
//! Runs the real `berrione-core` scanning, hashing, deduplication, and cleanup engine
//! against seeded temporary Computer & USB directories plus an in-process mock Google Drive API v3.

use axum::extract::{Path as AxumPath, Query, State};
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::routing::{delete, get, patch, post};
use axum::{Json, Router};
use berrione_core::{
    CleanupExecutor, DeleteReport, DeleteRequest, DriveClientConfig, DuplicateGroup,
    GoogleDriveClient, ScanConfig, ScanOrchestrator, ScanProgress, ScanReport, SelectionStrategy,
    TrashBackend, VolumeInfo, apply_selection_strategy,
};
use berrione_desktop_lib::auth::DriveAuthStatus;
use berrione_desktop_lib::commands::ApiError;
use futures::stream::Stream;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::convert::Infallible;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tempfile::TempDir;
use tokio::net::TcpListener;
use tokio::sync::{Mutex, RwLock, broadcast};
use tokio_stream::StreamExt;
use tokio_stream::wrappers::BroadcastStream;
use tokio_util::sync::CancellationToken;
use tower_http::cors::CorsLayer;
use tracing::info;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MockDriveFile {
    id: String,
    name: String,
    size: String,
    sha256_checksum: String,
    modified_time: String,
    parents: Vec<String>,
    mime_type: String,
    #[serde(skip)]
    trashed: bool,
}

#[derive(Debug, Clone)]
struct MockDriveStore {
    files: Arc<RwLock<Vec<MockDriveFile>>>,
}

impl MockDriveStore {
    fn new(initial: Vec<MockDriveFile>) -> Self {
        Self {
            files: Arc::new(RwLock::new(initial)),
        }
    }

    async fn reset(&self, initial: Vec<MockDriveFile>) {
        let mut guard = self.files.write().await;
        *guard = initial;
    }
}

struct TempTrashBackend;

impl TrashBackend for TempTrashBackend {
    fn trash_path(&self, path: &Path) -> berrione_core::Result<()> {
        fs::remove_file(path).map_err(|source| berrione_core::CoreError::IoPath {
            path: path.to_path_buf(),
            source,
        })
    }
}

struct E2eState {
    _temp_dir: TempDir,
    computer_dir: PathBuf,
    usb_dir: PathBuf,
    mock_drive_base_url: String,
    mock_drive_store: MockDriveStore,
    drive_connected: RwLock<bool>,
    active_cancel: Mutex<Option<CancellationToken>>,
    progress_tx: broadcast::Sender<ScanProgress>,
    cleanup_executor: CleanupExecutor,
}

#[derive(Debug, Serialize)]
struct BootstrapPayload {
    computer_root: PathBuf,
    usb_root: PathBuf,
    volumes: Vec<VolumeInfo>,
    gdrive: DriveAuthStatus,
}

#[derive(Debug, Deserialize)]
struct SmartSelectPayload {
    groups: Vec<DuplicateGroup>,
    strategy: SelectionStrategy,
}

fn sha256_hex(data: &[u8]) -> String {
    hex::encode(Sha256::digest(data))
}

fn seed_fixtures(computer_dir: &Path, usb_dir: &Path) -> std::io::Result<Vec<MockDriveFile>> {
    if computer_dir.exists() {
        fs::remove_dir_all(computer_dir)?;
    }
    if usb_dir.exists() {
        fs::remove_dir_all(usb_dir)?;
    }
    fs::create_dir_all(computer_dir.join("Reports"))?;
    fs::create_dir_all(computer_dir.join("Photos"))?;
    fs::create_dir_all(usb_dir.join("Backup"))?;

    // 1. 3-way duplicate (Computer + USB + Google Drive) — 24 KiB
    let report_bytes = vec![0x31u8; 24_576];
    let report_sha = sha256_hex(&report_bytes);
    fs::write(
        computer_dir.join("Reports/Q4-Financial-Report.pdf"),
        &report_bytes,
    )?;
    fs::write(
        usb_dir.join("Backup/Q4-Financial-Report-copy.pdf"),
        &report_bytes,
    )?;

    // 2. Computer <-> USB duplicate (BLAKE3) — 18 KiB
    let photo_bytes = b"RAW-PHOTO-PIXEL-STREAM-0123456789ABCDEF".repeat(480);
    fs::write(computer_dir.join("Photos/alps-sunset.jpg"), &photo_bytes)?;
    fs::write(usb_dir.join("Backup/alps-sunset-usb.jpg"), &photo_bytes)?;

    // 3. Same size as photo_bytes but edited in the middle — NOT a duplicate!
    let mut edited_photo = photo_bytes.clone();
    let mid = edited_photo.len() / 2;
    edited_photo[mid] ^= 0xFF;
    fs::write(
        computer_dir.join("Photos/alps-sunset-graded.jpg"),
        &edited_photo,
    )?;

    // 4. Unique files
    fs::write(
        computer_dir.join("notes.txt"),
        b"Unique local notes that should not show up in duplicates.",
    )?;
    fs::write(usb_dir.join("usb-readme.txt"), b"USB drive readme only.")?;

    // 5. Mock Google Drive files: 1 matches the 3-way report + 2 Drive-only duplicates
    let archive_bytes = vec![0x77u8; 12_288];
    let archive_sha = sha256_hex(&archive_bytes);

    Ok(vec![
        MockDriveFile {
            id: "drv_q4_report".to_string(),
            name: "Q4-Financial-Report-cloud.pdf".to_string(),
            size: report_bytes.len().to_string(),
            sha256_checksum: report_sha,
            modified_time: "2026-11-10T09:00:00Z".to_string(),
            parents: vec!["folder_finance".to_string()],
            mime_type: "application/pdf".to_string(),
            trashed: false,
        },
        MockDriveFile {
            id: "drv_archive_1".to_string(),
            name: "design-assets-v1.zip".to_string(),
            size: archive_bytes.len().to_string(),
            sha256_checksum: archive_sha.clone(),
            modified_time: "2026-10-01T14:30:00Z".to_string(),
            parents: vec!["folder_finance".to_string()],
            mime_type: "application/zip".to_string(),
            trashed: false,
        },
        MockDriveFile {
            id: "drv_archive_2".to_string(),
            name: "design-assets-v1-copy.zip".to_string(),
            size: archive_bytes.len().to_string(),
            sha256_checksum: archive_sha,
            modified_time: "2026-10-15T18:45:00Z".to_string(),
            parents: vec![],
            mime_type: "application/zip".to_string(),
            trashed: false,
        },
    ])
}

async fn mock_drive_list_files(
    State(store): State<MockDriveStore>,
    Query(params): Query<HashMap<String, String>>,
) -> Json<serde_json::Value> {
    let q = params.get("q").map(String::as_str).unwrap_or_default();
    if q.contains("mimeType = 'application/vnd.google-apps.folder'") {
        return Json(serde_json::json!({
            "files": [
                { "id": "folder_finance", "name": "Finance", "parents": [] }
            ]
        }));
    }

    let files = store.files.read().await;
    let active: Vec<&MockDriveFile> = files.iter().filter(|f| !f.trashed).collect();
    Json(serde_json::json!({ "files": active }))
}

async fn mock_drive_trash_file(
    State(store): State<MockDriveStore>,
    AxumPath(file_id): AxumPath<String>,
) -> (StatusCode, Json<serde_json::Value>) {
    let mut files = store.files.write().await;
    if let Some(found) = files.iter_mut().find(|f| f.id == file_id) {
        found.trashed = true;
        return (
            StatusCode::OK,
            Json(serde_json::json!({ "id": file_id, "trashed": true })),
        );
    }
    (
        StatusCode::NOT_FOUND,
        Json(serde_json::json!({ "error": "not found" })),
    )
}

async fn mock_drive_delete_file(
    State(store): State<MockDriveStore>,
    AxumPath(file_id): AxumPath<String>,
) -> StatusCode {
    let mut files = store.files.write().await;
    files.retain(|f| f.id != file_id);
    StatusCode::NO_CONTENT
}

fn build_volumes(state: &E2eState) -> Vec<VolumeInfo> {
    vec![VolumeInfo {
        id: "vol:usb-sandisk".to_string(),
        name: "SANDISK_64G".to_string(),
        mount_point: state.usb_dir.clone(),
        file_system: "exFAT".to_string(),
        total_bytes: 64 * 1024 * 1024 * 1024,
        available_bytes: 41 * 1024 * 1024 * 1024,
        is_removable: true,
        is_external: true,
    }]
}

async fn current_drive_status(state: &E2eState) -> DriveAuthStatus {
    let connected = *state.drive_connected.read().await;
    DriveAuthStatus {
        connected,
        account_email: connected.then(|| "alex.demo@example.com".to_string()),
        has_env_client_id: true,
    }
}

async fn api_health() -> &'static str {
    "ok"
}

async fn api_bootstrap(State(state): State<Arc<E2eState>>) -> Json<BootstrapPayload> {
    Json(BootstrapPayload {
        computer_root: state.computer_dir.clone(),
        usb_root: state.usb_dir.clone(),
        volumes: build_volumes(&state),
        gdrive: current_drive_status(&state).await,
    })
}

async fn api_volumes(State(state): State<Arc<E2eState>>) -> Json<Vec<VolumeInfo>> {
    Json(build_volumes(&state))
}

async fn api_gdrive_status(State(state): State<Arc<E2eState>>) -> Json<DriveAuthStatus> {
    Json(current_drive_status(&state).await)
}

async fn api_gdrive_disconnect(State(state): State<Arc<E2eState>>) -> Json<DriveAuthStatus> {
    *state.drive_connected.write().await = false;
    Json(current_drive_status(&state).await)
}

async fn api_gdrive_connect(State(state): State<Arc<E2eState>>) -> Json<DriveAuthStatus> {
    *state.drive_connected.write().await = true;
    Json(current_drive_status(&state).await)
}

async fn api_scan(
    State(state): State<Arc<E2eState>>,
    Json(config): Json<ScanConfig>,
) -> Result<Json<ScanReport>, (StatusCode, Json<ApiError>)> {
    let cancel = CancellationToken::new();
    {
        let mut active = state.active_cancel.lock().await;
        if let Some(prev) = active.take() {
            prev.cancel();
        }
        *active = Some(cancel.clone());
    }

    let drive_client = if config.include_gdrive && *state.drive_connected.read().await {
        let client = GoogleDriveClient::new(
            DriveClientConfig::new("e2e-mock-token", "alex.demo@example.com")
                .with_base_url(&state.mock_drive_base_url),
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiError::from(e))))?;
        Some(Arc::new(client))
    } else {
        None
    };

    let tx = state.progress_tx.clone();
    let result = ScanOrchestrator::new()
        .run_scan(config, drive_client, cancel, move |progress| {
            let _ = tx.send(progress);
        })
        .await;

    *state.active_cancel.lock().await = None;

    result
        .map(Json)
        .map_err(|err| (StatusCode::BAD_REQUEST, Json(ApiError::from(err))))
}

async fn api_cancel_scan(State(state): State<Arc<E2eState>>) -> StatusCode {
    let active = state.active_cancel.lock().await;
    if let Some(ref token) = *active {
        token.cancel();
    }
    StatusCode::OK
}

async fn api_smart_select(Json(payload): Json<SmartSelectPayload>) -> Json<Vec<String>> {
    Json(apply_selection_strategy(&payload.groups, payload.strategy))
}

async fn api_delete(
    State(state): State<Arc<E2eState>>,
    Json(request): Json<DeleteRequest>,
) -> Result<Json<DeleteReport>, (StatusCode, Json<ApiError>)> {
    let drive_client = if *state.drive_connected.read().await {
        let client = GoogleDriveClient::new(
            DriveClientConfig::new("e2e-mock-token", "alex.demo@example.com")
                .with_base_url(&state.mock_drive_base_url),
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(ApiError::from(e))))?;
        Some(Arc::new(client))
    } else {
        None
    };

    state
        .cleanup_executor
        .execute(&request, drive_client)
        .await
        .map(Json)
        .map_err(|err| (StatusCode::BAD_REQUEST, Json(ApiError::from(err))))
}

async fn api_reset(State(state): State<Arc<E2eState>>) -> Result<StatusCode, StatusCode> {
    let initial = seed_fixtures(&state.computer_dir, &state.usb_dir)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state.mock_drive_store.reset(initial).await;
    *state.drive_connected.write().await = true;
    Ok(StatusCode::OK)
}

async fn api_events(
    State(state): State<Arc<E2eState>>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let rx = state.progress_tx.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(|msg| match msg {
        Ok(progress) => serde_json::to_string(&progress)
            .ok()
            .map(|data| Ok(Event::default().event("scan-progress").data(data))),
        Err(_) => None,
    });
    Sse::new(stream).keep_alive(KeepAlive::default())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .try_init();

    let port: u16 = std::env::var("E2E_SERVER_PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(14321);

    let temp_dir = TempDir::new()?;
    let computer_dir = temp_dir.path().join("computer");
    let usb_dir = temp_dir.path().join("usb_sandisk");
    let initial_drive_files = seed_fixtures(&computer_dir, &usb_dir)?;

    // Start in-process mock Google Drive API v3 server on an ephemeral port.
    let mock_drive_store = MockDriveStore::new(initial_drive_files);
    let drive_router = Router::new()
        .route("/drive/v3/files", get(mock_drive_list_files))
        .route("/drive/v3/files/{file_id}", patch(mock_drive_trash_file))
        .route("/drive/v3/files/{file_id}", delete(mock_drive_delete_file))
        .with_state(mock_drive_store.clone());

    let drive_listener = TcpListener::bind("127.0.0.1:0").await?;
    let drive_addr = drive_listener.local_addr()?;
    tokio::spawn(async move {
        let _ = axum::serve(drive_listener, drive_router).await;
    });

    let (progress_tx, _) = broadcast::channel(64);
    let state = Arc::new(E2eState {
        _temp_dir: temp_dir,
        computer_dir,
        usb_dir,
        mock_drive_base_url: format!("http://{drive_addr}"),
        mock_drive_store,
        drive_connected: RwLock::new(true),
        active_cancel: Mutex::new(None),
        progress_tx,
        cleanup_executor: CleanupExecutor::new(Arc::new(TempTrashBackend)),
    });

    let app = Router::new()
        .route("/api/health", get(api_health))
        .route("/api/bootstrap", get(api_bootstrap))
        .route("/api/volumes", get(api_volumes))
        .route("/api/gdrive/status", get(api_gdrive_status))
        .route("/api/gdrive/connect", post(api_gdrive_connect))
        .route("/api/gdrive/disconnect", post(api_gdrive_disconnect))
        .route("/api/scan", post(api_scan))
        .route("/api/scan/cancel", post(api_cancel_scan))
        .route("/api/smart-select", post(api_smart_select))
        .route("/api/delete", post(api_delete))
        .route("/api/reset", post(api_reset))
        .route("/api/events", get(api_events))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let listener = TcpListener::bind(format!("127.0.0.1:{port}")).await?;
    info!(port, mock_drive = %drive_addr, "Berrione E2E server listening");
    axum::serve(listener, app).await?;
    Ok(())
}
