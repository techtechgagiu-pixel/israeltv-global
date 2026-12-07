'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import type { Locale } from '@israeltv/shared';
import { I18nProvider } from '@/i18n/provider';
import { usePrefs } from '@/stores/prefs';

export function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }));
  const tvMode = usePrefs((s) => s.tvMode);
  useEffect(() => { document.documentElement.dataset.tv = String(tvMode); }, [tvMode]);
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return <QueryClientProvider client={qc}><I18nProvider initial={locale}>{children}</I18nProvider></QueryClientProvider>;
}
