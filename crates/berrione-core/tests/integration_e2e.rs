#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

use berrione_core::{
    CleanupExecutor, CoreError, DeleteMode, DeleteRequest, DriveClientConfig, GoogleDriveClient,
    HashAlgorithm, ScanConfig, ScanOrchestrator, ScanRoot, SelectionStrategy, SourceKind,
    TrashBackend, apply_selection_strategy,
};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tempfile::tempdir;
use tokio_util::sync::CancellationToken;
use wiremock::matchers::{header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

struct MockTrash {
    removed: Mutex<Vec<String>>,
}

impl MockTrash {
    fn new() -> Self {
        Self {
            removed: Mutex::new(Vec::new()),
        }
    }
}

impl TrashBackend for MockTrash {
    fn trash_path(&self, target: &Path) -> berrione_core::Result<()> {
        fs::remove_file(target)?;
        self.removed
            .lock()
            .expect("lock")
            .push(target.to_string_lossy().to_string());
        Ok(())
    }
}

fn sha256_hex(data: &[u8]) -> String {
    hex::encode(Sha256::digest(data))
}

#[tokio::test]
async fn full_three_way_local_usb_and_gdrive_dedup_and_cleanup() {
    let local_dir = tempdir().expect("local tempdir");
    let usb_dir = tempdir().expect("usb tempdir");

    // 1. 3-way duplicate (Computer + USB + Google Drive) — 16 KiB payload.
    let shared_payload = vec![0x5Au8; 16_384];
    let shared_sha256 = sha256_hex(&shared_payload);
    fs::write(local_dir.path().join("report.pdf"), &shared_payload).expect("write local");
    fs::write(usb_dir.path().join("report_backup.pdf"), &shared_payload).expect("write usb");

    // 2. Local <-> USB only duplicate (BLAKE3 path).
    let video_payload = b"unique-video-bytes-for-local-and-usb-only-check-1234567890".repeat(300);
    fs::write(local_dir.path().join("clip.mp4"), &video_payload).expect("write local clip");
    fs::write(usb_dir.path().join("clip_copy.mp4"), &video_payload).expect("write usb clip");

    // 3. Same size as clip.mp4, same head & tail, different middle byte — MUST NOT be flagged!
    let mut almost_same = video_payload.clone();
    let mid = almost_same.len() / 2;
    almost_same[mid] ^= 0xFF;
    fs::write(local_dir.path().join("clip_edited.mp4"), &almost_same).expect("write edited clip");

    // 4. Unique file & excluded file & empty file.
    fs::write(local_dir.path().join("unique.txt"), b"only one copy").expect("write unique");
    fs::write(local_dir.path().join("empty.txt"), b"").expect("write empty");
    fs::write(local_dir.path().join(".DS_Store"), &shared_payload).expect("write ds_store");

    // 5. Mock Google Drive API v3 server (folder lookup + paginated files + trash endpoint).
    let mock_server = MockServer::start().await;

    // Folder list query
    Mock::given(method("GET"))
        .and(path("/drive/v3/files"))
        .and(query_param(
            "q",
            "trashed = false and mimeType = 'application/vnd.google-apps.folder'",
        ))
        .and(header("authorization", "Bearer test-token"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "files": [
                { "id": "folder_work", "name": "Work", "parents": [] }
            ]
        })))
        .mount(&mock_server)
        .await;

    // Page 1 of binary files (contains the 3-way match + a Drive-only duplicate #1 + a Google Doc without size)
    let drive_only_sha256 = sha256_hex(b"cloud-only-duplicate-payload-9999");
    Mock::given(method("GET"))
        .and(path("/drive/v3/files"))
        .and(query_param(
            "q",
            "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "nextPageToken": "page-2",
            "files": [
                {
                    "id": "drv_report_1",
                    "name": "report_cloud.pdf",
                    "size": shared_payload.len().to_string(),
                    "sha256Checksum": shared_sha256,
                    "modifiedTime": "2026-06-01T12:00:00Z",
                    "parents": ["folder_work"],
                    "mimeType": "application/pdf"
                },
                {
                    "id": "drv_only_1",
                    "name": "archive_a.zip",
                    "size": "33",
                    "sha256Checksum": drive_only_sha256,
                    "modifiedTime": "2026-06-01T10:00:00Z",
                    "parents": ["folder_work"],
                    "mimeType": "application/zip"
                },
                {
                    "id": "drv_gdoc",
                    "name": "Meeting Notes",
                    "mimeType": "application/vnd.google-apps.document"
                }
            ]
        })))
        .with_priority(2)
        .mount(&mock_server)
        .await;

    // Page 2 of binary files (contains Drive-only duplicate #2)
    Mock::given(method("GET"))
        .and(path("/drive/v3/files"))
        .and(query_param("pageToken", "page-2"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "files": [
                {
                    "id": "drv_only_2",
                    "name": "archive_b.zip",
                    "size": "33",
                    "sha256Checksum": drive_only_sha256,
                    "modifiedTime": "2026-06-02T10:00:00Z",
                    "parents": [],
                    "mimeType": "application/zip"
                }
            ]
        })))
        .with_priority(1)
        .mount(&mock_server)
        .await;

    // Trash endpoint for drv_report_1 & drv_only_2
    Mock::given(method("PATCH"))
        .and(path("/drive/v3/files/drv_report_1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "id": "drv_report_1",
            "trashed": true
        })))
        .expect(1)
        .mount(&mock_server)
        .await;

    Mock::given(method("PATCH"))
        .and(path("/drive/v3/files/drv_only_2"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "id": "drv_only_2",
            "trashed": true
        })))
        .expect(1)
        .mount(&mock_server)
        .await;

    let drive_client = Arc::new(
        GoogleDriveClient::new(
            DriveClientConfig::new("test-token", "alice@example.com")
                .with_base_url(mock_server.uri()),
        )
        .expect("drive client"),
    );

    let config = ScanConfig {
        roots: vec![
            ScanRoot {
                path: local_dir.path().to_path_buf(),
                source: SourceKind::Local,
            },
            ScanRoot {
                path: usb_dir.path().to_path_buf(),
                source: SourceKind::Usb {
                    volume_name: "SANDISK_64G".to_string(),
                    mount_point: usb_dir.path().to_path_buf(),
                },
            },
        ],
        include_gdrive: true,
        ..ScanConfig::default()
    };

    let orchestrator = ScanOrchestrator::new();
    let report = orchestrator
        .run_scan(
            config,
            Some(Arc::clone(&drive_client)),
            CancellationToken::new(),
            |_| {},
        )
        .await
        .expect("scan report");

    assert!(
        report.warnings.is_empty(),
        "warnings: {:?}",
        report.warnings
    );
    assert_eq!(report.duplicate_group_count, 3);
    assert_eq!(report.duplicate_file_count, 7); // 3-way + 2 local/usb + 2 drive-only

    // Verify 3-way group (Local + USB + Google Drive) matched via zero-download SHA-256.
    let three_way = report
        .groups
        .iter()
        .find(|g| g.files.len() == 3)
        .expect("3-way group");
    assert_eq!(three_way.hash_algorithm, HashAlgorithm::Sha256);
    assert_eq!(
        three_way.reclaimable_bytes,
        (shared_payload.len() as u64) * 2
    );
    assert!(
        three_way
            .files
            .iter()
            .any(|f| f.display_path == "My Drive/Work/report_cloud.pdf")
    );

    // Verify Local <-> USB group matched via BLAKE3 and excluded clip_edited.mp4.
    let local_usb = report
        .groups
        .iter()
        .find(|g| g.hash_algorithm == HashAlgorithm::Blake3)
        .expect("blake3 group");
    assert_eq!(local_usb.files.len(), 2);
    assert!(!local_usb.files.iter().any(|f| f.name == "clip_edited.mp4"));

    // Smart select: prefer Computer over USB and Google Drive.
    let to_delete = apply_selection_strategy(&report.groups, SelectionStrategy::PreferLocalOverAll);
    assert_eq!(to_delete.len(), 4); // 2 from 3-way (USB+Drive), 1 from local/usb (USB), 1 from drive-only

    let mock_trash = Arc::new(MockTrash::new());
    let executor = CleanupExecutor::new(Arc::clone(&mock_trash) as Arc<dyn TrashBackend>);

    let delete_report = executor
        .execute(
            &DeleteRequest {
                groups: report.groups,
                selected_file_ids: to_delete,
                mode: DeleteMode::Trash,
                allow_delete_all: false,
            },
            Some(drive_client),
        )
        .await
        .expect("delete report");

    assert_eq!(delete_report.deleted_count, 4);
    assert_eq!(delete_report.failed_count, 0);
    // Computer originals stay untouched; USB duplicates were trashed.
    assert!(local_dir.path().join("report.pdf").exists());
    assert!(local_dir.path().join("clip.mp4").exists());
    assert!(!usb_dir.path().join("report_backup.pdf").exists());
    assert!(!usb_dir.path().join("clip_copy.mp4").exists());
}

#[cfg(unix)]
#[tokio::test]
async fn unix_hardlinks_are_not_flagged_as_duplicates() {
    let dir = tempdir().expect("tempdir");
    let orig = dir.path().join("original.bin");
    let link = dir.path().join("hardlink.bin");
    fs::write(&orig, b"shared inode content").expect("write");
    fs::hard_link(&orig, &link).expect("hardlink");

    let report = ScanOrchestrator::new()
        .run_scan(
            ScanConfig {
                roots: vec![ScanRoot {
                    path: dir.path().to_path_buf(),
                    source: SourceKind::Local,
                }],
                ..ScanConfig::default()
            },
            None,
            CancellationToken::new(),
            |_| {},
        )
        .await
        .expect("scan");

    assert_eq!(report.duplicate_group_count, 0);
}

#[tokio::test]
async fn gdrive_without_auth_returns_auth_required_error() {
    let err = ScanOrchestrator::new()
        .run_scan(
            ScanConfig {
                roots: vec![],
                include_gdrive: true,
                ..ScanConfig::default()
            },
            None,
            CancellationToken::new(),
            |_| {},
        )
        .await
        .unwrap_err();

    assert!(matches!(err, CoreError::AuthRequired));
}
