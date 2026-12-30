import { ExternalLink, FileText } from 'lucide-react';
import { formatBytes, formatDateTime } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { DuplicateGroup, FileEntry } from '../types/ipc';
import { SourceBadge } from './SourceBadge';

interface FilePreviewPaneProps {
  file: FileEntry | null;
  group: DuplicateGroup | null;
  isSelectedForDelete: boolean;
  onRevealLocal: (path: string) => void;
}

export function FilePreviewPane({
  file,
  group,
  isSelectedForDelete,
  onRevealLocal,
}: FilePreviewPaneProps) {
  const { locale, t } = useI18n();

  if (!file || !group) {
    return (
      <aside className="hidden w-[288px] shrink-0 flex-col items-center justify-center border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 text-center xl:flex">
        <FileText className="mb-3 h-5 w-5 text-[var(--text-muted)]" strokeWidth={1.5} />
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          {t('inspector.emptyTitle')}
        </p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{t('inspector.emptyBody')}</p>
      </aside>
    );
  }

  return (
    <aside className="hidden w-[288px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 xl:flex overflow-y-auto">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <h2
          className="truncate text-sm font-medium text-[var(--text-primary)]"
          title={file.name}
        >
          {file.name}
        </h2>
        <div className="mt-2">
          <SourceBadge source={file.source} />
        </div>
      </div>

      <dl className="mt-5 space-y-4 text-xs">
        <div>
          <dt className="text-[var(--text-muted)]">{t('inspector.status')}</dt>
          <dd className="mt-1 flex items-center gap-2 font-medium">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                isSelectedForDelete ? 'bg-[var(--semantic-danger)]' : 'bg-[var(--semantic-ok)]'
              }`}
            />
            <span
              className={
                isSelectedForDelete
                  ? 'text-[var(--semantic-danger)]'
                  : 'text-[var(--text-primary)]'
              }
            >
              {isSelectedForDelete ? t('inspector.markedCleanup') : t('inspector.preserved')}
            </span>
          </dd>
        </div>

        <div>
          <dt className="text-[var(--text-muted)]">{t('inspector.fullPath')}</dt>
          <dd className="mt-1 break-all font-mono-tabular text-xs leading-relaxed text-[var(--text-secondary)]">
            {file.display_path}
          </dd>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-[var(--text-muted)]">{t('inspector.exactSize')}</dt>
            <dd className="mt-1 font-mono-tabular font-medium text-[var(--text-primary)]">
              {formatBytes(file.size)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">{t('inspector.groupCopies')}</dt>
            <dd className="mt-1 font-mono-tabular font-medium text-[var(--text-primary)]">
              {t('inspector.filesCount', { count: group.files.length })}
            </dd>
          </div>
        </div>

        <div>
          <dt className="text-[var(--text-muted)]">{t('inspector.lastModified')}</dt>
          <dd className="mt-1 font-mono-tabular text-[var(--text-secondary)]">
            {file.modified_at ? formatDateTime(file.modified_at, locale) : t('inspector.unknown')}
          </dd>
        </div>

        <div>
          <dt className="flex items-center justify-between text-[var(--text-muted)]">
            <span>{t('inspector.verifiedDigest')}</span>
            <span className="font-mono-tabular text-[var(--text-secondary)]">
              {group.hash_algorithm}
            </span>
          </dt>
          <dd className="mt-2 break-all rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 font-mono-tabular text-xs leading-relaxed text-[var(--text-secondary)]">
            {group.hash_hex}
          </dd>
        </div>
      </dl>

      {file.local_path && (
        <button
          type="button"
          onClick={() => onRevealLocal(file.local_path!)}
          className="mt-6 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--bg-raised)] active:scale-[0.98]"
        >
          <ExternalLink className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
          {t('inspector.reveal')}
        </button>
      )}
    </aside>
  );
}
