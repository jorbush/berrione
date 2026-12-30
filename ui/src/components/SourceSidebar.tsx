import { useState } from 'react';
import {
  Folder,
  FolderPlus,
  HardDrive,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Unplug,
} from 'lucide-react';
import { formatBytes, splitDisplayPath } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { DriveAuthStatus, VolumeInfo } from '../types/ipc';
import { Checkbox } from './Checkbox';

interface SourceSidebarProps {
  localFolders: string[];
  volumes: VolumeInfo[];
  selectedVolumeIds: Set<string>;
  gdriveStatus: DriveAuthStatus;
  includeGdrive: boolean;
  isScanning: boolean;
  onAddFolderPicker: () => void;
  onAddFolderManual: (path: string) => void;
  onRemoveLocalFolder: (path: string) => void;
  onToggleVolume: (volumeId: string) => void;
  onRefreshVolumes: () => void;
  onToggleGdrive: (enabled: boolean) => void;
  onOpenGdriveModal: () => void;
  onDisconnectGdrive: () => void;
  onOpenSettings: () => void;
}

function BerrioneMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2.5"
        y="3.5"
        width="10"
        height="12"
        rx="2"
        stroke="var(--text-muted)"
        strokeWidth="1.5"
      />
      <rect
        x="7.5"
        y="5.5"
        width="10"
        height="12"
        rx="2"
        fill="var(--bg-deep)"
        stroke="var(--text-primary)"
        strokeWidth="1.5"
      />
      <line
        x1="10"
        y1="9.5"
        x2="15"
        y2="9.5"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <line
        x1="10"
        y1="13"
        x2="14"
        y2="13"
        stroke="var(--text-muted)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SourceSidebar({
  localFolders,
  volumes,
  selectedVolumeIds,
  gdriveStatus,
  includeGdrive,
  isScanning,
  onAddFolderPicker,
  onAddFolderManual,
  onRemoveLocalFolder,
  onToggleVolume,
  onRefreshVolumes,
  onToggleGdrive,
  onOpenGdriveModal,
  onDisconnectGdrive,
  onOpenSettings,
}: SourceSidebarProps) {
  const { t } = useI18n();
  const [manualPath, setManualPath] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  const usbVolumes = volumes.filter((v) => v.is_external || v.is_removable);
  const internalVolumes = volumes.filter((v) => !v.is_external && !v.is_removable);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualPath.trim();
    if (!trimmed) return;
    onAddFolderManual(trimmed);
    setManualPath('');
    setShowManualInput(false);
  };

  return (
    <aside className="flex w-[264px] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-deep)]">
      {/* Wordmark header */}
      <div className="flex h-14 items-center gap-3 border-b border-[var(--border-hairline)] px-4">
        <BerrioneMark />
        <h1 className="text-base leading-none font-medium tracking-[-0.01em] text-[var(--text-primary)]">
          Berrione
        </h1>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        {/* Computer folders */}
        <section>
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {t('sidebar.computerFolders')}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowManualInput((v) => !v)}
                disabled={isScanning}
                title={t('sidebar.enterFolderPath')}
                aria-label={t('sidebar.enterFolderPath')}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={onAddFolderPicker}
                disabled={isScanning}
                title={t('sidebar.browseFolder')}
                aria-label={t('sidebar.browseFolder')}
                data-testid="add-folder-btn"
                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <FolderPlus className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {showManualInput && (
            <form onSubmit={handleManualSubmit} className="mb-2 flex gap-2 px-1">
              <input
                type="text"
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
                placeholder="/Users/you/Documents"
                data-testid="manual-folder-input"
                className="h-8 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                className="h-8 shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover-strong)]"
              >
                {t('sidebar.add')}
              </button>
            </form>
          )}

          {localFolders.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--border-hairline)] px-3 py-3 text-xs text-[var(--text-muted)]">
              {t('sidebar.noFolders')}
            </p>
          ) : (
            <ul className="space-y-1">
              {localFolders.map((folder) => {
                const { fileName, parentTrail } = splitDisplayPath(folder, folder);
                return (
                  <li
                    key={folder}
                    data-testid="local-folder-item"
                    className="surface-card-shadow group flex min-h-9 items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--source-local)]"
                      />
                      <div className="min-w-0">
                        <div
                          className="truncate font-medium text-[var(--text-primary)]"
                          title={folder}
                        >
                          {fileName}
                        </div>
                        {parentTrail && (
                          <div
                            className="truncate font-mono-tabular text-xs text-[var(--text-muted)]"
                            title={folder}
                          >
                            {parentTrail}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveLocalFolder(folder)}
                      disabled={isScanning}
                      aria-label={t('sidebar.removeFolder', { path: folder })}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] opacity-60 transition-[opacity,color] duration-150 hover:text-[var(--semantic-danger)] hover:opacity-100 disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* USB & external drives */}
        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {t('sidebar.usbDrives')}
            </span>
            <button
              type="button"
              onClick={onRefreshVolumes}
              disabled={isScanning}
              title={`${t('sidebar.refreshDrives')} (⌘R)`}
              aria-label={t('sidebar.refreshDrives')}
              data-testid="refresh-volumes-btn"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>

          {usbVolumes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--border-hairline)] px-3 py-3 text-xs text-[var(--text-muted)]">
              {t('sidebar.noUsbDrives')}
            </p>
          ) : (
            <ul className="space-y-1">
              {usbVolumes.map((vol) => {
                const checked = selectedVolumeIds.has(vol.id);
                const usedBytes = Math.max(0, vol.total_bytes - vol.available_bytes);
                const usedPct =
                  vol.total_bytes > 0
                    ? Math.min(100, Math.round((usedBytes / vol.total_bytes) * 100))
                    : 0;
                return (
                  <li key={vol.id}>
                    <label
                      data-testid={`usb-volume-${vol.name}`}
                      className={`flex cursor-pointer flex-col gap-2 rounded-lg border px-3 py-3 transition-colors duration-150 ${
                        checked
                          ? 'surface-active-highlight border-[var(--border-strong)] bg-[var(--bg-surface)]'
                          : 'border-[var(--border-hairline)] bg-transparent hover:bg-[var(--bg-surface)]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={checked}
                            disabled={isScanning}
                            onChange={() => onToggleVolume(vol.id)}
                          />
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              checked ? 'bg-[var(--source-usb)]' : 'bg-[var(--text-muted)]'
                            }`}
                          />
                          <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {vol.name}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                          {vol.file_system || 'usb'}
                        </span>
                      </div>

                      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                        <div
                          className="h-full origin-left bg-[var(--text-secondary)]"
                          style={{ transform: `scaleX(${usedPct / 100})` }}
                        />
                      </div>

                      <div className="flex items-center justify-between font-mono-tabular text-xs text-[var(--text-muted)]">
                        <span>{t('sidebar.free', { size: formatBytes(vol.available_bytes) })}</span>
                        <span>{formatBytes(vol.total_bytes)}</span>
                      </div>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          {internalVolumes.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer rounded-md px-2 py-1 text-xs text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-secondary)]">
                {t('sidebar.internalDisks', { count: internalVolumes.length })}
              </summary>
              <ul className="mt-1 space-y-1">
                {internalVolumes.map((vol) => {
                  const checked = selectedVolumeIds.has(vol.id);
                  return (
                    <li key={vol.id}>
                      <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]">
                        <Checkbox
                          checked={checked}
                          disabled={isScanning}
                          onChange={() => onToggleVolume(vol.id)}
                        />
                        <HardDrive
                          className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                          strokeWidth={1.5}
                        />
                        <span className="truncate">{vol.name}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </section>

        {/* Google Drive */}
        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {t('sidebar.googleDrive')}
            </span>
          </div>

          <div
            data-testid="gdrive-card"
            className={`rounded-lg border p-3 transition-colors duration-150 ${
              gdriveStatus.connected && includeGdrive
                ? 'surface-active-highlight border-[var(--border-strong)] bg-[var(--bg-surface)]'
                : 'border-[var(--border-hairline)] bg-transparent'
            }`}
          >
            {gdriveStatus.connected ? (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-start gap-2">
                  <div className="pt-0.5">
                    <Checkbox
                      checked={includeGdrive}
                      disabled={isScanning}
                      data-testid="include-gdrive-checkbox"
                      onChange={(e) => onToggleGdrive(e.target.checked)}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          includeGdrive ? 'bg-[var(--source-drive)]' : 'bg-[var(--text-muted)]'
                        }`}
                      />
                      <span>{t('sidebar.includeGdrive')}</span>
                    </div>
                    <div className="mt-1 truncate font-mono-tabular text-xs text-[var(--text-muted)]">
                      {gdriveStatus.account_email ?? t('sidebar.connected')}
                    </div>
                  </div>
                </label>

                <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                  <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                    {t('sidebar.sha256Metadata')}
                  </span>
                  <button
                    type="button"
                    onClick={onDisconnectGdrive}
                    disabled={isScanning}
                    data-testid="disconnect-gdrive-btn"
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--semantic-danger)] disabled:opacity-40"
                  >
                    <Unplug className="h-4 w-4" strokeWidth={1.5} />
                    <span>{t('sidebar.disconnect')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-secondary)]">{t('sidebar.gdriveHint')}</p>
                <button
                  type="button"
                  onClick={onOpenGdriveModal}
                  disabled={isScanning}
                  data-testid="connect-gdrive-btn"
                  className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover-strong)] disabled:opacity-40"
                >
                  <Folder className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
                  {t('sidebar.connectGdrive')}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Pinned footer: Settings trigger */}
      <div className="border-t border-[var(--border-hairline)] p-3">
        <button
          type="button"
          onClick={onOpenSettings}
          data-testid="open-settings-btn"
          className="flex h-9 w-full items-center justify-between rounded-lg px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          <span className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.5} />
            <span>{t('sidebar.settings')}</span>
          </span>
          <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono-tabular text-xs text-[var(--text-muted)]">
            ⌘,
          </kbd>
        </button>
      </div>
    </aside>
  );
}
