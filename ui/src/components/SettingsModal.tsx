import { Check, Monitor, Moon, Sun, X } from 'lucide-react';
import { useEffect } from 'react';
import { SUPPORTED_LOCALES, useI18n } from '../lib/i18n';
import { useTheme, type ThemePreference } from '../lib/theme';

interface SettingsModalProps {
  onClose: () => void;
}

export function SettingsModal({ onClose }: SettingsModalProps) {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale, t } = useI18n();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const themeOptions: ReadonlyArray<{
    id: ThemePreference;
    label: string;
    icon: typeof Moon;
  }> = [
    { id: 'dark', label: t('settings.themeDark'), icon: Moon },
    { id: 'light', label: t('settings.themeLight'), icon: Sun },
    { id: 'system', label: t('settings.themeSystem'), icon: Monitor },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      data-testid="settings-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-backdrop)] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-panel-shadow w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <h2
            id="settings-modal-title"
            className="text-sm font-medium text-[var(--text-primary)]"
          >
            {t('settings.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('deleteModal.closeAria')}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-6 px-5 py-5">
          {/* Appearance / Theme */}
          <section className="space-y-3">
            <div>
              <h3 className="text-xs font-medium text-[var(--text-primary)]">
                {t('settings.appearance')}
              </h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {t('settings.appearanceHint')}
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label={t('settings.appearance')}
              className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1"
            >
              {themeOptions.map(({ id, label, icon: Icon }) => {
                const active = theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`theme-option-${id}`}
                    onClick={() => setTheme(id)}
                    className={`flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors duration-150 ${
                      active
                        ? 'surface-active-highlight bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                        : 'border border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Language */}
          <section className="space-y-3 border-t border-[var(--border-hairline)] pt-5">
            <div>
              <h3 className="text-xs font-medium text-[var(--text-primary)]">
                {t('settings.language')}
              </h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {t('settings.languageHint')}
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label={t('settings.language')}
              className="space-y-1.5"
            >
              {SUPPORTED_LOCALES.map((item) => {
                const active = locale === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`lang-option-${item.code}`}
                    onClick={() => setLocale(item.code)}
                    className={`flex h-10 w-full items-center justify-between rounded-lg border px-3 text-xs transition-colors duration-150 ${
                      active
                        ? 'surface-active-highlight border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="w-6 font-mono-tabular text-[var(--text-muted)]">
                        {item.label}
                      </span>
                      <span>{item.nativeName}</span>
                    </span>
                    {active && (
                      <Check
                        className="h-4 w-4 text-[var(--accent)]"
                        strokeWidth={1.75}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-[var(--border-hairline)] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            data-testid="settings-done-btn"
            className="btn-primary-highlight inline-flex h-8 items-center rounded-lg bg-[var(--btn-primary-bg)] px-4 text-xs font-medium text-[var(--btn-primary-text)] transition-[background-color,transform] duration-150 hover:bg-[var(--btn-primary-hover)] active:scale-[0.98]"
          >
            {t('settings.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
