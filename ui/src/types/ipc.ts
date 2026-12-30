export type SourceKind =
  | { kind: 'local' }
  | { kind: 'usb'; volume_name: string; mount_point: string }
  | { kind: 'google_drive'; account_email: string };

export interface VolumeInfo {
  id: string;
  name: string;
  mount_point: string;
  file_system: string;
  total_bytes: number;
  available_bytes: number;
  is_removable: boolean;
  is_external: boolean;
}

export interface ScanRoot {
  path: string;
  source: SourceKind;
}

export interface ScanConfig {
  roots: ScanRoot[];
  include_gdrive: boolean;
  min_size_bytes: number;
  include_hidden: boolean;
  follow_symlinks: boolean;
  exclude_globs: string[];
}

export interface FileEntry {
  id: string;
  name: string;
  display_path: string;
  local_path: string | null;
  drive_file_id: string | null;
  size: number;
  modified_at: string | null;
  source: SourceKind;
  remote_sha256: string | null;
  remote_md5: string | null;
}

export type HashAlgorithm = 'blake3' | 'sha256' | 'md5';

export interface DuplicateGroup {
  group_id: string;
  hash_algorithm: HashAlgorithm;
  hash_hex: string;
  file_size: number;
  reclaimable_bytes: number;
  files: FileEntry[];
}

export interface ScanWarning {
  path: string;
  message: string;
}

export type ScanPhase =
  | 'discovering'
  | 'grouping_by_size'
  | 'partial_hashing'
  | 'full_hashing'
  | 'completed'
  | 'cancelled';

export interface ScanProgress {
  phase: ScanPhase;
  files_discovered: number;
  files_hashed: number;
  files_to_hash: number;
  bytes_hashed: number;
  current_item: string | null;
}

export interface ScanReport {
  total_files_scanned: number;
  total_bytes_scanned: number;
  duplicate_group_count: number;
  duplicate_file_count: number;
  total_reclaimable_bytes: number;
  duration_ms: number;
  groups: DuplicateGroup[];
  warnings: ScanWarning[];
}

export type SelectionStrategy =
  | 'keep_newest'
  | 'keep_oldest'
  | 'prefer_local_over_usb'
  | 'prefer_local_over_drive'
  | 'prefer_local_over_all'
  | 'keep_shortest_path';

export type DeleteMode = 'trash' | 'permanent';

export interface DeleteRequest {
  groups: DuplicateGroup[];
  selected_file_ids: string[];
  mode: DeleteMode;
  allow_delete_all: boolean;
}

export interface DeleteItemOutcome {
  file_id: string;
  display_path: string;
  source: SourceKind;
  freed_bytes: number;
  success: boolean;
  error: string | null;
}

export interface DeleteReport {
  mode: DeleteMode;
  deleted_count: number;
  failed_count: number;
  total_freed_bytes: number;
  outcomes: DeleteItemOutcome[];
}

export interface DriveAuthStatus {
  connected: boolean;
  account_email: string | null;
  has_env_client_id: boolean;
}

export interface ApiError {
  code: string;
  message: string;
}

export interface BootstrapPayload {
  computer_root: string;
  usb_root: string;
  volumes: VolumeInfo[];
  gdrive: DriveAuthStatus;
}
