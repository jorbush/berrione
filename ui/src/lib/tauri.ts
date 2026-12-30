import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  ApiError,
  BootstrapPayload,
  DeleteReport,
  DeleteRequest,
  DriveAuthStatus,
  DuplicateGroup,
  ScanConfig,
  ScanProgress,
  ScanReport,
  SelectionStrategy,
  VolumeInfo,
} from '../types/ipc';

const E2E_API_URL = import.meta.env.VITE_E2E_API_URL as string | undefined;

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isE2eMode(): boolean {
  return Boolean(E2E_API_URL) && !isTauriRuntime();
}

async function httpJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = (E2E_API_URL ?? '').replace(/\/$/, '');
  const res = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiError | null;
    const err: ApiError = body ?? {
      code: 'HTTP_ERROR',
      message: `Request failed with status ${res.status}`,
    };
    throw err;
  }
  return (await res.json()) as T;
}

export async function fetchE2eBootstrap(): Promise<BootstrapPayload | null> {
  if (!isE2eMode()) return null;
  return httpJson<BootstrapPayload>('/api/bootstrap');
}

export async function listVolumes(): Promise<VolumeInfo[]> {
  if (isTauriRuntime()) {
    return invoke<VolumeInfo[]>('list_volumes');
  }
  if (isE2eMode()) {
    return httpJson<VolumeInfo[]>('/api/volumes');
  }
  return [];
}

export async function startScan(config: ScanConfig): Promise<ScanReport> {
  if (isTauriRuntime()) {
    return invoke<ScanReport>('start_scan', { config });
  }
  return httpJson<ScanReport>('/api/scan', {
    method: 'POST',
    body: JSON.stringify(config),
  });
}

export async function cancelScan(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('cancel_scan');
    return;
  }
  if (isE2eMode()) {
    const base = (E2E_API_URL ?? '').replace(/\/$/, '');
    await fetch(`${base}/api/scan/cancel`, { method: 'POST' });
  }
}

export async function smartSelect(
  groups: DuplicateGroup[],
  strategy: SelectionStrategy,
): Promise<string[]> {
  if (isTauriRuntime()) {
    return invoke<string[]>('smart_select', { groups, strategy });
  }
  return httpJson<string[]>('/api/smart-select', {
    method: 'POST',
    body: JSON.stringify({ groups, strategy }),
  });
}

export async function deleteDuplicates(request: DeleteRequest): Promise<DeleteReport> {
  if (isTauriRuntime()) {
    return invoke<DeleteReport>('delete_duplicates', { request });
  }
  return httpJson<DeleteReport>('/api/delete', {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

export async function revealInFileManager(path: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('reveal_in_file_manager', { path });
  }
}

export async function getDriveStatus(): Promise<DriveAuthStatus> {
  if (isTauriRuntime()) {
    return invoke<DriveAuthStatus>('gdrive_status');
  }
  if (isE2eMode()) {
    return httpJson<DriveAuthStatus>('/api/gdrive/status');
  }
  return { connected: false, account_email: null, has_env_client_id: false };
}

export async function connectDrive(
  clientId?: string,
  clientSecret?: string,
): Promise<DriveAuthStatus> {
  if (isTauriRuntime()) {
    return invoke<DriveAuthStatus>('gdrive_connect', {
      clientId: clientId || null,
      clientSecret: clientSecret || null,
    });
  }
  return httpJson<DriveAuthStatus>('/api/gdrive/connect', { method: 'POST' });
}

export async function disconnectDrive(): Promise<DriveAuthStatus> {
  if (isTauriRuntime()) {
    return invoke<DriveAuthStatus>('gdrive_disconnect');
  }
  return httpJson<DriveAuthStatus>('/api/gdrive/disconnect', { method: 'POST' });
}

export async function pickLocalDirectory(): Promise<string | null> {
  if (isTauriRuntime()) {
    const selected = await open({
      directory: true,
      multiple: false,
      title: 'Select folder to scan for duplicates',
    });
    return typeof selected === 'string' ? selected : null;
  }
  return null;
}

export async function subscribeScanProgress(
  onProgress: (progress: ScanProgress) => void,
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<ScanProgress>('scan-progress', (event) => {
      onProgress(event.payload);
    });
  }
  if (isE2eMode() && typeof EventSource !== 'undefined') {
    const base = (E2E_API_URL ?? '').replace(/\/$/, '');
    const es = new EventSource(`${base}/api/events`);
    const listener = (evt: MessageEvent<string>) => {
      try {
        onProgress(JSON.parse(evt.data) as ScanProgress);
      } catch {
        // ignore malformed progress frame
      }
    };
    es.addEventListener('scan-progress', listener as EventListener);
    return () => {
      es.removeEventListener('scan-progress', listener as EventListener);
      es.close();
    };
  }
  return () => {};
}

export function normalizeApiError(err: unknown): ApiError {
  if (err && typeof err === 'object' && 'message' in err) {
    const candidate = err as { code?: unknown; message?: unknown };
    return {
      code: typeof candidate.code === 'string' ? candidate.code : 'UNKNOWN_ERROR',
      message: String(candidate.message),
    };
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: err instanceof Error ? err.message : String(err),
  };
}
