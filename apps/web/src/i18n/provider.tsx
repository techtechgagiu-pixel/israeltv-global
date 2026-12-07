'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isRtl, type Locale } from '@israeltv/shared';
import { translate, type MessageKey } from './messages';
import { usePrefs } from '@/stores/prefs';

type T = (k: MessageKey, v?: Record<string, string | number>) => string;
const Ctx = createContext<{ locale: Locale; t: T; dir: 'rtl' | 'ltr'; setLocale: (l: Locale) => void } | null>(null);

export function I18nProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const stored = usePrefs((s) => s.locale);
  const setPrefs = usePrefs((s) => s.set);
  // The itv_locale cookie is the source of truth (server renders with it); the store mirrors it after mount.
  const [mounted, setMounted] = useState(false);
  const locale = mounted ? stored : initial;
  const setLocale = useCallback((l: Locale) => {
    setPrefs({ locale: l });
    document.cookie = `itv_locale=${l}; path=/; max-age=31536000; samesite=lax`;
  }, [setPrefs]);
  useEffect(() => { setLocale(initial); setMounted(true); }, [initial, setLocale]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl(locale) ? 'rtl' : 'ltr';
  }, [locale]);
  const t = useCallback<T>((k, v) => translate(locale, k, v), [locale]);
  const value = useMemo(() => ({ locale, t, dir: (isRtl(locale) ? 'rtl' : 'ltr') as 'rtl' | 'ltr', setLocale }), [locale, t, setLocale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useI18n() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useI18n outside provider');
  return c;
}
/** Localized channel name with fallback chain locale → en → default name. */
export function localName(names: Record<string, string> | undefined, fallback: string, locale: Locale) {
  return names?.[locale] ?? (locale !== 'he' ? names?.en : undefined) ?? fallback;
}
