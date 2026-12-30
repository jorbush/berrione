import { AlertTriangle, Check, ListChecks, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  findUnsafeFullGroups,
  formatBytes,
  formatDate,
  isCrossSourceGroup,
  splitDisplayPath,
} from '../lib/format';
import { useI18n } from '../lib/i18n';
import type {
  DuplicateGroup,
  FileEntry,
  ScanReport,
  SelectionStrategy,
} from '../types/ipc';
import { Checkbox } from './Checkbox';
import { ReclaimLedger } from './ReclaimLedger';
import { SourceBadge } from './SourceBadge';

type GroupFilter = 'all' | 'cross_source' | 'local' | 'usb' | 'google_drive';

interface DuplicateListProps {
  report: ScanReport;
  selectedFileIds: Set<string>;
  activeFileId: string | null;
  onToggleFile: (fileId: string) => void;
  onInspectFile: (file: FileEntry, group: DuplicateGroup) => void;
  onSmartSelect: (strategy: SelectionStrategy) => void;
  onClearSelection: () => void;
  onOpenDeleteModal: () => void;
}

export function DuplicateList({
  report,
  selectedFileIds,
  activeFileId,
  onToggleFile,
  onInspectFile,
  onSmartSelect,
  onClearSelection,
  onOpenDeleteModal,
}: DuplicateListProps) {
  const { locale, t } = useI18n();
  const [filter, setFilter] = useState<GroupFilter>('all');
  const [strategy, setStrategy] = useState<SelectionStrategy>('prefer_local_over_all');

  const filteredGroups = useMemo(() => {
    return report.groups.filter((group) => {
      switch (filter) {
        case 'all':
          return true;
        case 'cross_source':
          return isCrossSourceGroup(group);
        case 'local':
          return group.files.some((f) => f.source.kind === 'local');
        case 'usb':
          return group.files.some((f) => f.source.kind === 'usb');
        case 'google_drive':
          return group.files.some((f) => f.source.kind === 'google_drive');
      }
    });
  }, [report.groups, filter]);

  const selectedBytes = useMemo(() => {
    let total = 0;
    for (const g of report.groups) {
      for (const f of g.files) {
        if (selectedFileIds.has(f.id)) {
          total += f.size;
        }
      }
    }
    return total;
  }, [report.groups, selectedFileIds]);

  const unsafeGroups = useMemo(
    () => findUnsafeFullGroups(report.groups, selectedFileIds),
    [report.groups, selectedFileIds],
  );

  return (
    <div className="animate-results-enter flex flex-1 flex-col min-w-0 overflow-hidden">
      <ReclaimLedger
        report={report}
        selectedCount={selectedFileIds.size}
        selectedBytes={selectedBytes}
      />

      {/* Consolidated filter & action toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-3">
        <div className="flex items-center gap-1" role="tablist" aria-label={t('filter.aria')}>
          {(
            [
              ['all', t('filter.all')],
              ['cross_source', t('filter.cross_source')],
              ['local', t('filter.local')],
              ['usb', t('filter.usb')],
              ['google_drive', t('filter.google_drive')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              data-testid={`filter-${key}`}
              className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                filter === key
                  ? 'surface-active-highlight bg-[var(--bg-raised)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('strategy.aria')}
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as SelectionStrategy)}
            data-testid="smart-select-strategy"
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus:outline-none"
          >
            <option value="prefer_local_over_all">{t('strategy.prefer_local_over_all')}</option>
            <option value="prefer_local_over_usb">{t('strategy.prefer_local_over_usb')}</option>
            <option value="prefer_local_over_drive">{t('strategy.prefer_local_over_drive')}</option>
            <option value="keep_newest">{t('strategy.keep_newest')}</option>
            <option value="keep_oldest">{t('strategy.keep_oldest')}</option>
            <option value="keep_shortest_path">{t('strategy.keep_shortest_path')}</option>
          </select>

          <button
            type="button"
            onClick={() => onSmartSelect(strategy)}
            data-testid="smart-select-btn"
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-3 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--bg-hover-strong)] active:scale-[0.98]"
          >
            <ListChecks className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
            {t('action.smartSelect')}
          </button>

          {selectedFileIds.size > 0 && (
            <button
              type="button"
              onClick={onClearSelection}
              className="h-8 rounded-lg px-2 text-xs text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)]"
            >
              {t('action.clear')}
            </button>
          )}

          <button
            type="button"
            disabled={selectedFileIds.size === 0}
            onClick={onOpenDeleteModal}
            data-testid="review-cleanup-btn"
            className={`inline-flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed ${
              selectedFileIds.size > 0
                ? 'bg-[var(--semantic-danger)] text-[var(--semantic-danger-text)] hover:bg-[var(--semantic-danger-hover)]'
                : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-60'
            }`}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            {t('action.cleanSelected', { count: selectedFileIds.size })}
          </button>
        </div>
      </div>

      {unsafeGroups.length > 0 && (
        <div
          role="alert"
          data-testid="unsafe-all-copies-banner"
          className="flex items-center gap-2 border-b border-[var(--accent-border)] bg-[var(--accent-soft)] px-6 py-3 text-xs text-[var(--text-primary)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
          <span>
            {unsafeGroups.length === 1
              ? t('group.unsafeBannerOne', { count: unsafeGroups.length })
              : t('group.unsafeBannerMany', { count: unsafeGroups.length })}
          </span>
        </div>
      )}

      {/* Duplicate groups ledger */}
      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
        {filteredGroups.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-hairline)] text-center px-6">
            <Check className="mb-2 h-5 w-5 text-[var(--semantic-ok)]" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {report.duplicate_group_count === 0
                ? t('group.noneFoundTitle')
                : t('group.noFilterMatchTitle')}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {report.duplicate_group_count === 0
                ? t('group.noneFoundBody')
                : t('group.noFilterMatchBody')}
            </p>
          </div>
        ) : (
          filteredGroups.map((group) => {
            const crossSource = isCrossSourceGroup(group);
            const allChecked = group.files.every((f) => selectedFileIds.has(f.id));
            return (
              <section
                key={group.group_id}
                data-testid="duplicate-group"
                className={`surface-card-shadow overflow-hidden rounded-xl border bg-[var(--bg-surface)] transition-colors duration-150 ${
                  allChecked
                    ? 'border-[var(--accent-border)]'
                    : 'border-[var(--border-hairline)]'
                }`}
              >
                <div className="flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {group.files[0]?.name}
                    </span>
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)] shrink-0">
                      {t('group.copies', {
                        count: group.files.length,
                        size: formatBytes(group.file_size),
                      })}
                    </span>
                    {crossSource && (
                      <span className="hidden md:inline text-xs text-[var(--text-secondary)] shrink-0">
                        {t('group.crossSource')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span
                      title={`${group.hash_algorithm}: ${group.hash_hex}`}
                      className="hidden sm:inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono-tabular text-xs text-[var(--text-muted)]"
                    >
                      <span>{group.hash_algorithm}</span>
                      <span className="text-[var(--text-faint)]">·</span>
                      <span className="text-[var(--text-secondary)]">
                        {group.hash_hex.slice(0, 8)}
                      </span>
                    </span>
                    <span className="font-mono-tabular text-xs font-medium text-[var(--accent)]">
                      {t('group.reclaimable', { size: formatBytes(group.reclaimable_bytes) })}
                    </span>
                  </div>
                </div>

                <ul className="divide-y divide-[var(--border-hairline)]">
                  {group.files.map((file) => {
                    const checked = selectedFileIds.has(file.id);
                    const isActive = activeFileId === file.id;
                    const { fileName, parentTrail } = splitDisplayPath(
                      file.display_path,
                      file.name,
                    );

                    return (
                      <li
                        key={file.id}
                        data-testid={`duplicate-file-${file.name}`}
                        onClick={() => onInspectFile(file, group)}
                        className={`relative flex h-11 cursor-pointer items-center gap-4 px-4 transition-colors duration-150 ${
                          isActive
                            ? 'surface-active-highlight bg-[var(--bg-raised)]'
                            : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {checked && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-0 left-0 w-0.5 bg-[var(--semantic-danger)]"
                          />
                        )}

                        <Checkbox
                          checked={checked}
                          tone="danger"
                          aria-label={t('group.selectFileAria', { path: file.display_path })}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => onToggleFile(file.id)}
                        />

                        <div className="w-36 shrink-0">
                          <SourceBadge source={file.source} />
                        </div>

                        <div
                          className="flex flex-1 items-baseline gap-2 min-w-0"
                          title={file.display_path}
                        >
                          <span
                            className={`truncate text-xs font-medium ${
                              checked
                                ? 'text-[var(--text-muted)] line-through'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {fileName}
                          </span>
                          {parentTrail && (
                            <span className="truncate font-mono-tabular text-xs text-[var(--text-muted)]">
                              {parentTrail}
                            </span>
                          )}
                        </div>

                        <span className="shrink-0 whitespace-nowrap text-right font-mono-tabular text-xs text-[var(--text-muted)]">
                          {formatDate(file.modified_at, locale)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
