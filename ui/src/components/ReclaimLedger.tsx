import { computeReclaimBySource, formatBytes } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { ScanReport } from '../types/ipc';

interface ReclaimLedgerProps {
  report: ScanReport;
  selectedCount: number;
  selectedBytes: number;
}

export function ReclaimLedger({
  report,
  selectedCount,
  selectedBytes,
}: ReclaimLedgerProps) {
  const { t } = useI18n();
  const breakdown = computeReclaimBySource(report.groups);
  const total = Math.max(1, breakdown.totalBytes);

  const segments = [
    {
      key: 'local',
      label: t('source.local'),
      bytes: breakdown.localBytes,
      color: 'bg-[var(--source-local)]',
      pct: (breakdown.localBytes / total) * 100,
    },
    {
      key: 'usb',
      label: t('source.usbPlural'),
      bytes: breakdown.usbBytes,
      color: 'bg-[var(--source-usb)]',
      pct: (breakdown.usbBytes / total) * 100,
    },
    {
      key: 'drive',
      label: t('source.google_drive'),
      bytes: breakdown.driveBytes,
      color: 'bg-[var(--source-drive)]',
      pct: (breakdown.driveBytes / total) * 100,
    },
  ].filter((s) => s.bytes > 0);

  return (
    <section
      aria-label={t('ledger.aria')}
      className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="text-xs text-[var(--text-muted)]">{t('ledger.reclaimable')}</div>
          <div className="mt-1 flex items-baseline gap-3">
            <span
              data-testid="kpi-reclaimable"
              className="font-mono-tabular text-[28px] leading-none font-medium text-[var(--text-primary)]"
            >
              {formatBytes(report.total_reclaimable_bytes)}
            </span>
            {report.total_bytes_scanned > 0 && report.total_reclaimable_bytes > 0 && (
              <span className="font-mono-tabular text-xs text-[var(--accent)]">
                {t('ledger.ofScanned', {
                  pct: Math.max(
                    1,
                    Math.round(
                      (report.total_reclaimable_bytes / report.total_bytes_scanned) * 100,
                    ),
                  ),
                  total: formatBytes(report.total_bytes_scanned),
                })}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div>
            <div className="text-xs text-[var(--text-muted)]">{t('ledger.filesScanned')}</div>
            <div
              data-testid="kpi-files-scanned"
              className="mt-1 font-mono-tabular text-sm font-medium text-[var(--text-primary)]"
            >
              {report.total_files_scanned.toLocaleString()}
            </div>
          </div>
          <div className="h-7 w-px bg-[var(--border-hairline)]" />
          <div>
            <div className="text-xs text-[var(--text-muted)]">{t('ledger.duplicateGroups')}</div>
            <div
              data-testid="kpi-group-count"
              className="mt-1 font-mono-tabular text-sm font-medium text-[var(--text-primary)]"
            >
              {report.duplicate_group_count.toLocaleString()}
            </div>
          </div>
          <div className="h-7 w-px bg-[var(--border-hairline)]" />
          <div>
            <div className="text-xs text-[var(--text-muted)]">{t('ledger.selected')}</div>
            <div
              data-testid="kpi-selected"
              className={`mt-1 font-mono-tabular text-sm font-medium ${
                selectedCount > 0 ? 'text-[var(--semantic-danger)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {selectedCount} ({formatBytes(selectedBytes)})
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex h-2 w-full overflow-hidden rounded-[4px] bg-[var(--bg-raised)] gap-[2px]">
          {segments.length === 0 ? (
            <div className="h-full w-full bg-[var(--bg-raised)]" />
          ) : (
            segments.map((seg) => (
              <div
                key={seg.key}
                title={`${seg.label}: ${formatBytes(seg.bytes)}`}
                className={`h-full ${seg.color}`}
                style={{ width: `${seg.pct}%` }}
              />
            ))
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <div className="flex flex-wrap items-center gap-4">
            {segments.length === 0 ? (
              <span>{t('ledger.noRedundant')}</span>
            ) : (
              segments.map((seg) => (
                <span key={seg.key} className="inline-flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full ${seg.color}`} />
                  <span className="text-[var(--text-secondary)]">{seg.label}</span>
                  <span className="font-mono-tabular text-[var(--text-muted)]">
                    {formatBytes(seg.bytes)}
                  </span>
                </span>
              ))
            )}
          </div>
          <span className="font-mono-tabular text-[var(--text-muted)]">
            {t('ledger.completedIn', { ms: report.duration_ms })}
          </span>
        </div>
      </div>
    </section>
  );
}
