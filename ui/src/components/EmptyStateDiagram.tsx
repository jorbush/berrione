import { Play } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface EmptyStateDiagramProps {
  canScan: boolean;
  localCount: number;
  usbCount: number;
  gdriveEnabled: boolean;
  onStartScan: () => void;
}

export function EmptyStateDiagram({
  canScan,
  localCount,
  usbCount,
  gdriveEnabled,
  onStartScan,
}: EmptyStateDiagramProps) {
  const { t } = useI18n();

  const foldersText =
    localCount === 1
      ? t('empty.foldersOne', { count: localCount })
      : t('empty.foldersMany', { count: localCount });

  const volumesText =
    usbCount === 1
      ? t('empty.volumesOne', { count: usbCount })
      : t('empty.volumesMany', { count: usbCount });

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto px-8 py-12">
      <div className="grid w-full max-w-4xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-2 font-mono-tabular text-xs text-[var(--text-muted)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span>{t('empty.eyebrow')}</span>
          </div>

          <h2 className="text-[28px] leading-[1.18] font-medium text-[var(--text-primary)] tracking-[-0.015em]">
            {t('empty.title')}
          </h2>

          <p className="max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
            {t('empty.body')}
          </p>

          <div className="pt-1">
            <button
              type="button"
              disabled={!canScan}
              onClick={onStartScan}
              className="btn-primary-highlight inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 text-sm font-medium text-[var(--btn-primary-text)] transition-[background-color,transform] duration-150 hover:bg-[var(--btn-primary-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-4 w-4 fill-current" strokeWidth={1.5} />
              {t('empty.cta')}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="surface-card-shadow rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
            <div className="mb-4 flex items-center justify-between font-mono-tabular text-xs text-[var(--text-muted)]">
              <span>{t('empty.pipeline')}</span>
              <span>{t('empty.zeroDownload')}</span>
            </div>

            <svg
              viewBox="0 0 420 236"
              fill="none"
              role="img"
              aria-label={t('empty.pipeline')}
              className="w-full h-auto"
            >
              {/* Source nodes */}
              <g>
                <rect
                  x="8"
                  y="14"
                  width="126"
                  height="52"
                  rx="8"
                  fill="var(--bg-canvas)"
                  stroke={localCount > 0 ? 'var(--source-local)' : 'var(--border-strong)'}
                  strokeOpacity={localCount > 0 ? 0.55 : 1}
                />
                <circle
                  cx="24"
                  cy="33"
                  r="3.5"
                  fill={localCount > 0 ? 'var(--source-local)' : 'var(--text-faint)'}
                />
                <text
                  x="36"
                  y="37"
                  fill="var(--text-primary)"
                  fontSize="12"
                  fontFamily="IBM Plex Sans, sans-serif"
                  fontWeight="500"
                >
                  {t('source.local')}
                </text>
                <text
                  x="24"
                  y="54"
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {foldersText}
                </text>

                <rect
                  x="8"
                  y="92"
                  width="126"
                  height="52"
                  rx="8"
                  fill="var(--bg-canvas)"
                  stroke={usbCount > 0 ? 'var(--source-usb)' : 'var(--border-strong)'}
                  strokeOpacity={usbCount > 0 ? 0.55 : 1}
                />
                <circle
                  cx="24"
                  cy="111"
                  r="3.5"
                  fill={usbCount > 0 ? 'var(--source-usb)' : 'var(--text-faint)'}
                />
                <text
                  x="36"
                  y="115"
                  fill="var(--text-primary)"
                  fontSize="12"
                  fontFamily="IBM Plex Sans, sans-serif"
                  fontWeight="500"
                >
                  {t('source.usbPlural')}
                </text>
                <text
                  x="24"
                  y="132"
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {volumesText}
                </text>

                <rect
                  x="8"
                  y="170"
                  width="126"
                  height="52"
                  rx="8"
                  fill="var(--bg-canvas)"
                  stroke={gdriveEnabled ? 'var(--source-drive)' : 'var(--border-strong)'}
                  strokeOpacity={gdriveEnabled ? 0.55 : 1}
                />
                <circle
                  cx="24"
                  cy="189"
                  r="3.5"
                  fill={gdriveEnabled ? 'var(--source-drive)' : 'var(--text-faint)'}
                />
                <text
                  x="36"
                  y="193"
                  fill="var(--text-primary)"
                  fontSize="12"
                  fontFamily="IBM Plex Sans, sans-serif"
                  fontWeight="500"
                >
                  {t('source.google_drive')}
                </text>
                <text
                  x="24"
                  y="210"
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {gdriveEnabled ? t('sidebar.sha256Metadata') : t('empty.notIncluded')}
                </text>
              </g>

              {/* Connecting bus lines */}
              <path
                d="M134 40 H176 V118 H206"
                stroke={localCount > 0 ? 'var(--source-local)' : 'var(--border-strong)'}
                strokeOpacity={localCount > 0 ? 0.5 : 1}
                strokeWidth="1.25"
              />
              <path
                d="M134 118 H206"
                stroke={usbCount > 0 ? 'var(--source-usb)' : 'var(--border-strong)'}
                strokeOpacity={usbCount > 0 ? 0.65 : 1}
                strokeWidth="1.25"
              />
              <path
                d="M134 196 H176 V118 H206"
                stroke={gdriveEnabled ? 'var(--source-drive)' : 'var(--border-strong)'}
                strokeOpacity={gdriveEnabled ? 0.5 : 1}
                strokeWidth="1.25"
              />

              {/* Verification stage stack */}
              <rect
                x="206"
                y="26"
                width="206"
                height="184"
                rx="10"
                fill="var(--bg-canvas)"
                stroke="var(--border-strong)"
              />

              <text
                x="222"
                y="54"
                fill="var(--text-muted)"
                fontSize="11"
                fontFamily="IBM Plex Mono, monospace"
              >
                01
              </text>
              <text
                x="246"
                y="54"
                fill="var(--text-primary)"
                fontSize="12"
                fontFamily="IBM Plex Sans, sans-serif"
                fontWeight="500"
              >
                {t('empty.stage1')}
              </text>
              <line x1="222" y1="68" x2="396" y2="68" stroke="var(--border-hairline)" />

              <text
                x="222"
                y="94"
                fill="var(--text-muted)"
                fontSize="11"
                fontFamily="IBM Plex Mono, monospace"
              >
                02
              </text>
              <text
                x="246"
                y="94"
                fill="var(--text-primary)"
                fontSize="12"
                fontFamily="IBM Plex Sans, sans-serif"
                fontWeight="500"
              >
                {t('empty.stage2')}
              </text>
              <line x1="222" y1="108" x2="396" y2="108" stroke="var(--border-hairline)" />

              <text
                x="222"
                y="134"
                fill="var(--accent)"
                fontSize="11"
                fontFamily="IBM Plex Mono, monospace"
              >
                03
              </text>
              <text
                x="246"
                y="134"
                fill="var(--text-primary)"
                fontSize="12"
                fontFamily="IBM Plex Sans, sans-serif"
                fontWeight="500"
              >
                {t('empty.stage3')}
              </text>
              <line x1="222" y1="148" x2="396" y2="148" stroke="var(--border-hairline)" />

              <rect
                x="222"
                y="162"
                width="174"
                height="32"
                rx="6"
                fill="var(--bg-surface)"
                stroke="var(--border-hairline)"
              />
              <circle cx="236" cy="178" r="3" fill="var(--semantic-ok)" />
              <text
                x="248"
                y="182"
                fill="var(--text-secondary)"
                fontSize="11"
                fontFamily="IBM Plex Mono, monospace"
              >
                blake3 · sha256
              </text>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
