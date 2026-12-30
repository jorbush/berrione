import { Loader2, Play, SlidersHorizontal, Square } from 'lucide-react';
import { useState } from 'react';
import { formatBytes } from '../lib/format';
import { translatePhase, useI18n } from '../lib/i18n';
import type { ScanProgress } from '../types/ipc';
import { Checkbox } from './Checkbox';

interface ScanControlsProps {
  isScanning: boolean;
  canScan: boolean;
  progress: ScanProgress | null;
  minSizeBytes: number;
  includeHidden: boolean;
  excludeGlobsText: string;
  onMinSizeChange: (bytes: number) => void;
  onIncludeHiddenChange: (value: boolean) => void;
  onExcludeGlobsChange: (text: string) => void;
  onStartScan: () => void;
  onCancelScan: () => void;
}

export function ScanControls({
  isScanning,
  canScan,
  progress,
  minSizeBytes,
  includeHidden,
  excludeGlobsText,
  onMinSizeChange,
  onIncludeHiddenChange,
  onExcludeGlobsChange,
  onStartScan,
  onCancelScan,
}: ScanControlsProps) {
  const { locale, t } = useI18n();
  const [showFilters, setShowFilters] = useState(false);

  const hashRatio =
    progress && progress.files_to_hash > 0
      ? Math.min(1, progress.files_hashed / progress.files_to_hash)
      : null;

  return (
    <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
      <div className="flex h-14 items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-3">
          {isScanning ? (
            <button
              type="button"
              onClick={onCancelScan}
              data-testid="cancel-scan-btn"
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.98]"
            >
              <Square
                className="h-4 w-4 fill-current text-[var(--semantic-danger)]"
                strokeWidth={1.5}
              />
              {t('controls.cancel')}
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartScan}
              disabled={!canScan}
              data-testid="start-scan-btn"
              className="btn-primary-highlight inline-flex h-8 items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 text-xs font-medium text-[var(--btn-primary-text)] transition-[background-color,transform] duration-150 hover:bg-[var(--btn-primary-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-4 w-4 fill-current" strokeWidth={1.5} />
              {t('controls.scan')}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            disabled={isScanning}
            className={`inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors duration-150 disabled:opacity-40 ${
              showFilters
                ? 'border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.5} />
            {t('controls.options')}
          </button>
        </div>

        {isScanning && progress ? (
          <div
            className="flex items-center gap-3 text-xs text-[var(--text-secondary)]"
            data-testid="scan-progress"
          >
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" strokeWidth={1.5} />
            <span className="font-medium text-[var(--text-primary)]">
              {translatePhase(locale, progress.phase)}
            </span>
            <span className="font-mono-tabular text-[var(--text-muted)]">
              {t('controls.filesCount', { count: progress.files_discovered.toLocaleString() })}
              {hashRatio !== null ? ` · ${Math.round(hashRatio * 100)}%` : ''}
              {progress.bytes_hashed > 0 ? ` · ${formatBytes(progress.bytes_hashed)}` : ''}
            </span>
          </div>
        ) : (
          <div className="hidden sm:flex items-center gap-2 font-mono-tabular text-xs text-[var(--text-muted)]">
            <span>{t('controls.scanShortcut')}</span>
            <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--text-secondary)]">
              ⌘↵
            </kbd>
          </div>
        )}
      </div>

      {isScanning && progress && (
        <div className="px-6 pb-3 space-y-2">
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
            <div
              className="h-full origin-left bg-[var(--accent)] transition-transform duration-150"
              style={{ transform: `scaleX(${hashRatio ?? 0.35})` }}
            />
          </div>
          {progress.current_item && (
            <p className="truncate font-mono-tabular text-xs text-[var(--text-muted)]">
              {progress.current_item}
            </p>
          )}
        </div>
      )}

      {showFilters && (
        <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="space-y-2">
              <span className="block text-xs text-[var(--text-secondary)]">
                {t('controls.minSize')}
              </span>
              <select
                value={minSizeBytes}
                onChange={(e) => onMinSizeChange(Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:outline-none"
              >
                <option value={1}>{t('controls.minSize1B')}</option>
                <option value={1024}>1 KB</option>
                <option value={102_400}>100 KB</option>
                <option value={1_048_576}>1 MB</option>
                <option value={10_485_760}>10 MB</option>
              </select>
            </label>

            <label className="space-y-2">
              <span className="block text-xs text-[var(--text-secondary)]">
                {t('controls.excludeGlobs')}
              </span>
              <input
                type="text"
                value={excludeGlobsText}
                onChange={(e) => onExcludeGlobsChange(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:outline-none"
              />
            </label>

            <label className="flex h-9 cursor-pointer items-center gap-2 self-end text-xs text-[var(--text-secondary)]">
              <Checkbox
                checked={includeHidden}
                onChange={(e) => onIncludeHiddenChange(e.target.checked)}
              />
              <span>{t('controls.includeHidden')}</span>
            </label>
          </div>
        </div>
      )}
    </header>
  );
}
