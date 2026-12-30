import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../lib/i18n';
import { ThemeProvider } from '../lib/theme';
import { SettingsModal } from './SettingsModal';

describe('SettingsModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = 'en';
  });

  it('switches between dark and light theme and persists preference', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <I18nProvider>
          <SettingsModal onClose={vi.fn()} />
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    await user.click(screen.getByTestId('theme-option-light'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem('berrione.theme')).toBe('light');

    await user.click(screen.getByTestId('theme-option-dark'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('berrione.theme')).toBe('dark');
  });

  it('switches interface language across English, Spanish, and Catalan', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <I18nProvider>
          <SettingsModal onClose={vi.fn()} />
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();

    await user.click(screen.getByTestId('lang-option-es'));
    expect(screen.getByRole('heading', { name: 'Ajustes' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('es');

    await user.click(screen.getByTestId('lang-option-ca'));
    expect(screen.getByRole('heading', { name: 'Configuració' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('ca');
    expect(window.localStorage.getItem('berrione.locale')).toBe('ca');
  });
});
