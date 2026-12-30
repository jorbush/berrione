import { AlertTriangle, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { findUnsafeFullGroups, formatBytes } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { DeleteMode, DuplicateGroup } from '../types/ipc';
import { Checkbox } from './Checkbox';

interface DeleteConfirmModalProps {
  groups: DuplicateGroup[];
  selectedFileIds: Set<string>;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (mode: DeleteMode, allowDeleteAll: boolean) => void;
}

export function DeleteConfirmModal({
  groups,
  selectedFileIds,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<DeleteMode>('trash');
  const [overrideGuardrail, setOverrideGuardrail] = useState(false);

  const unsafeGroups = findUnsafeFullGroups(groups, selectedFileIds);
  const hasUnsafe = unsafeGroups.length > 0;

  let localCount = 0;
  let usbCount = 0;
  let driveCount = 0;
  let totalBytes = 0;

  for (const g of groups) {
    for (const f of g.files) {
      if (!selectedFileIds.has(f.id)) continue;
      totalBytes += f.size;
      if (f.source.kind === 'local') localCount += 1;
      else if (f.source.kind === 'usb') usbCount += 1;
      else driveCount += 1;
    }
  }

  const totalCount = localCount + usbCount + driveCount;
  const confirmDisabled = isDeleting || totalCount === 0 || (hasUnsafe && !overrideGuardrail);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      data-testid="delete-confirm-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-backdrop)] p-4"
    >
      <div className="modal-panel-shadow w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <h2 id="delete-modal-title" className="text-sm font-medium text-[var(--text-primary)]">
            {t('deleteModal.title')}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label={t('deleteModal.closeAria')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5 text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">{t('deleteModal.filesToClean')}</span>
              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {totalCount}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">{t('deleteModal.spaceToReclaim')}</span>
              <span className="font-mono-tabular font-medium text-[var(--accent)]">
                {formatBytes(totalBytes)}
              </span>
            </div>
            <div className="flex flex-wrap gap-3 border-t border-[var(--border-hairline)] pt-2 font-mono-tabular text-xs text-[var(--text-muted)]">
              {localCount > 0 && (
                <span>
                  {t('source.local')}: {localCount}
                </span>
              )}
              {usbCount > 0 && (
                <span>
                  {t('filter.usb')}: {usbCount}
                </span>
              )}
              {driveCount > 0 && (
                <span>
                  {t('source.google_drive')}: {driveCount}
                </span>
              )}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs text-[var(--text-muted)]">
              {t('deleteModal.actionLegend')}
            </legend>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors duration-150 ${
                mode === 'trash'
                  ? 'border-[var(--border-strong)] bg-[var(--bg-raised)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
              }`}
            >
              <input
                type="radio"
                name="delete-mode"
                value="trash"
                checked={mode === 'trash'}
                onChange={() => setMode('trash')}
                className="mt-0.5 accent-[var(--btn-primary-bg)]"
              />
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  {t('deleteModal.trashTitle')}
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t('deleteModal.trashDesc')}
                </div>
              </div>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors duration-150 ${
                mode === 'permanent'
                  ? 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
              }`}
            >
              <input
                type="radio"
                name="delete-mode"
                value="permanent"
                checked={mode === 'permanent'}
                onChange={() => setMode('permanent')}
                className="mt-0.5 accent-[var(--semantic-danger)]"
              />
              <div>
                <div className="font-medium text-[var(--semantic-danger)]">
                  {t('deleteModal.permanentTitle')}
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t('deleteModal.permanentDesc')}
                </div>
              </div>
            </label>
          </fieldset>

          {hasUnsafe && (
            <div
              data-testid="guardrail-warning"
              className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 space-y-3"
            >
              <div className="flex items-start gap-2">
                <ShieldAlert
                  className="h-4 w-4 shrink-0 text-[var(--accent)] mt-0.5"
                  strokeWidth={1.5}
                />
                <div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {t('deleteModal.guardrailTitle')}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {unsafeGroups.length === 1
                      ? t('deleteModal.guardrailBodyOne', { count: unsafeGroups.length })
                      : t('deleteModal.guardrailBodyMany', { count: unsafeGroups.length })}
                  </p>
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
                <Checkbox
                  checked={overrideGuardrail}
                  data-testid="override-guardrail-checkbox"
                  onChange={(e) => setOverrideGuardrail(e.target.checked)}
                />
                <span>{t('deleteModal.guardrailConfirm')}</span>
              </label>
            </div>
          )}

          {mode === 'permanent' && (
            <div className="flex items-center gap-2 text-xs text-[var(--semantic-danger)]">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{t('deleteModal.permanentWarn')}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] px-5 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="h-8 rounded-lg px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          >
            {t('deleteModal.cancel')}
          </button>
          <button
            type="button"
            disabled={confirmDisabled}
            data-testid="confirm-delete-btn"
            onClick={() => onConfirm(mode, overrideGuardrail)}
            className="inline-flex h-8 items-center gap-2 rounded-lg bg-[var(--semantic-danger)] px-4 text-xs font-medium text-[var(--semantic-danger-text)] transition-[background-color,transform] duration-150 hover:bg-[var(--semantic-danger-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isDeleting ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            )}
            {mode === 'trash' ? t('deleteModal.trashTitle') : t('deleteModal.permanentTitle')}
          </button>
        </div>
      </div>
    </div>
  );
}
