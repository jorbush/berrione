import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES, translate, translations, type TranslationKey } from './i18n';

describe('i18n translations (en, es, ca)', () => {
  const enKeys = Object.keys(translations.en) as TranslationKey[];

  it('includes English, Spanish, and Catalan locales with complete non-empty keys', () => {
    expect(SUPPORTED_LOCALES.map((l) => l.code)).toEqual(['en', 'es', 'ca']);

    for (const { code } of SUPPORTED_LOCALES) {
      const dict = translations[code];
      expect(Object.keys(dict).sort()).toEqual([...enKeys].sort());
      for (const key of enKeys) {
        expect(dict[key].trim().length, `Missing translation for ${code}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('interpolates parameters accurately across locales', () => {
    expect(translate('en', 'action.cleanSelected', { count: 4 })).toBe('Clean selected (4)');
    expect(translate('es', 'action.cleanSelected', { count: 4 })).toBe('Limpiar selección (4)');
    expect(translate('ca', 'action.cleanSelected', { count: 4 })).toBe('Netejar selecció (4)');
  });
});
