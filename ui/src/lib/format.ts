import type { DuplicateGroup, ScanPhase, SourceKind } from '../types/ipc';
import type { Locale } from './i18n';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

const intlLocaleMap: Record<Locale, string> = {
  en: 'en-US',
  es: 'es-ES',
  ca: 'ca-ES',
};

export function formatDate(iso: string | null, locale: Locale = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(intlLocaleMap[locale], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatDateTime(iso: string | null, locale: Locale = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(intlLocaleMap[locale], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sourceLabel(source: SourceKind): string {
  switch (source.kind) {
    case 'local':
      return 'Computer';
    case 'usb':
      return `USB · ${source.volume_name}`;
    case 'google_drive':
      return 'Google Drive';
  }
}

export function phaseLabel(phase: ScanPhase): string {
  switch (phase) {
    case 'discovering':
      return 'Discovering files';
    case 'grouping_by_size':
      return 'Grouping by file size';
    case 'partial_hashing':
      return 'Partial BLAKE3 check';
    case 'full_hashing':
      return 'Verifying cryptographic digests';
    case 'completed':
      return 'Scan complete';
    case 'cancelled':
      return 'Scan cancelled';
  }
}

export function isCrossSourceGroup(group: DuplicateGroup): boolean {
  const kinds = new Set(group.files.map((f) => f.source.kind));
  return kinds.size > 1;
}

export function findUnsafeFullGroups(
  groups: DuplicateGroup[],
  selectedIds: Set<string>,
): DuplicateGroup[] {
  return groups.filter(
    (g) => g.files.length > 0 && g.files.every((f) => selectedIds.has(f.id)),
  );
}

export function splitDisplayPath(
  displayPath: string,
  fallbackName: string,
): { fileName: string; parentTrail: string } {
  const normalized = displayPath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) {
    return { fileName: fallbackName, parentTrail: '' };
  }
  const fileName = parts[parts.length - 1] ?? fallbackName;
  const parents = parts.slice(0, -1);
  if (parents.length === 0) {
    return { fileName, parentTrail: '' };
  }
  const visibleParents = parents.slice(-2).join('/');
  const prefix = parents.length > 2 ? '…/' : '';
  return { fileName, parentTrail: `${prefix}${visibleParents}` };
}

export interface SourceReclaimBreakdown {
  localBytes: number;
  usbBytes: number;
  driveBytes: number;
  totalBytes: number;
}

export function computeReclaimBySource(groups: DuplicateGroup[]): SourceReclaimBreakdown {
  let localBytes = 0;
  let usbBytes = 0;
  let driveBytes = 0;

  for (const group of groups) {
    for (const file of group.files.slice(1)) {
      if (file.source.kind === 'local') localBytes += file.size;
      else if (file.source.kind === 'usb') usbBytes += file.size;
      else driveBytes += file.size;
    }
  }

  return {
    localBytes,
    usbBytes,
    driveBytes,
    totalBytes: localBytes + usbBytes + driveBytes,
  };
}
