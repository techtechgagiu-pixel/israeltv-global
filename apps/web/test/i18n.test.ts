import { describe, expect, it } from 'vitest';
import { LOCALES, RTL_LOCALES } from '@israeltv/shared';
import { ALL_KEYS, MESSAGES, translate } from '@/i18n/messages';

describe('i18n catalogs', () => {
  for (const locale of LOCALES) {
    it(`${locale} has every key, non-empty`, () => {
      const missing = ALL_KEYS.filter((k) => !MESSAGES[locale][k]?.trim());
      expect(missing).toEqual([]);
    });
    it(`${locale} keeps interpolation placeholders`, () => {
      for (const k of ALL_KEYS) {
        const vars = ((MESSAGES.en[k] ?? '').match(/\{\w+\}/g) ?? []).sort();
        expect([k, ((MESSAGES[locale][k] ?? '').match(/\{\w+\}/g) ?? []).sort()]).toEqual([k, vars]);
      }
    });
  }
  it('interpolates variables', () => {
    expect(translate('en', 'plans.trial', { n: 7 })).toContain('7');
  });
  it('declares Hebrew and Arabic as RTL', () => {
    expect([...RTL_LOCALES].sort()).toEqual(['ar', 'he']);
  });
});
