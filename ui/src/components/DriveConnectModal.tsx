import { Cloud, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../lib/i18n';

interface DriveConnectModalProps {
  hasEnvClientId: boolean;
  isConnecting: boolean;
  error: string | null;
  onCancel: () => void;
  onConnect: (clientId: string, clientSecret: string) => void;
}

export function DriveConnectModal({
  hasEnvClientId,
  isConnecting,
  error,
  onCancel,
  onConnect,
}: DriveConnectModalProps) {
  const { t } = useI18n();
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConnect(clientId.trim(), clientSecret.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdrive-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-backdrop)] p-4"
    >
      <div className="modal-panel-shadow w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.5} />
            <h2 id="gdrive-modal-title" className="text-sm font-medium text-[var(--text-primary)]">
              {t('driveModal.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isConnecting}
            aria-label={t('deleteModal.closeAria')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5 text-xs">
          <p className="leading-relaxed text-[var(--text-secondary)]">{t('driveModal.body')}</p>

          <label className="block space-y-2">
            <span className="block text-xs text-[var(--text-secondary)]">
              {t('driveModal.clientIdLabel')}{' '}
              {hasEnvClientId && (
                <span className="text-[var(--semantic-ok)]">{t('driveModal.envDetected')}</span>
              )}
            </span>
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder={
                hasEnvClientId
                  ? t('driveModal.clientIdPlaceholderEnv')
                  : t('driveModal.clientIdPlaceholder')
              }
              className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </label>

          <label className="block space-y-2">
            <span className="block text-xs text-[var(--text-secondary)]">
              {t('driveModal.secretLabel')}
            </span>
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={t('driveModal.secretPlaceholder')}
              className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </label>

          {error && (
            <div className="rounded-lg border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] p-3 text-[var(--text-primary)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isConnecting}
              className="h-8 rounded-lg px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
            >
              {t('deleteModal.cancel')}
            </button>
            <button
              type="submit"
              disabled={isConnecting || (!hasEnvClientId && !clientId.trim())}
              className="btn-primary-highlight inline-flex h-8 items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 text-xs font-medium text-[var(--btn-primary-text)] transition-[background-color,transform] duration-150 hover:bg-[var(--btn-primary-hover)] active:scale-[0.98] disabled:opacity-40"
            >
              {isConnecting && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />}
              {t('driveModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
