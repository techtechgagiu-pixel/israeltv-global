'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatTime } from '@israeltv/shared';
import { useI18n } from '@/i18n/provider';
import { api } from '@/lib/api';
import { Input } from '@/components/ui/primitives';
import { usePrefs } from '@/stores/prefs';

interface Res { intent: { category?: string; language?: string }; channels: Array<{ slug: string; name: string; category: string }>; programmes: Array<{ id: string; title: string; startsAt: string; channelSlug: string }> }
export default function SearchPage() {
  const { t } = useI18n();
  const tz = usePrefs((s) => s.timezone);
  const [q, setQ] = useState('');
  useEffect(() => { const init = new URLSearchParams(window.location.search).get('q'); if (init) setQ(init); }, []);
  const [deb, setDeb] = useState('');
  useEffect(() => { const h = setTimeout(() => setDeb(q.trim()), 250); return () => clearTimeout(h); }, [q]);
  const { data, isFetching } = useQuery({ queryKey: ['search', deb], queryFn: () => api<Res>(`/v1/search?q=${encodeURIComponent(deb)}`), enabled: deb.length >= 1 });
  return (
    <div className="container max-w-3xl space-y-6 py-8">
      <h1 className="text-2xl font-bold">{t('nav.search')}</h1>
      <Input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('nav.search')} className="h-12 text-base" />
      {data && (
        <div className="space-y-6" aria-busy={isFetching}>
          <section><h2 className="mb-2 font-semibold">{t('search.channels')}</h2>
            {data.channels.length ? <ul className="grid gap-2 sm:grid-cols-2">{data.channels.map((c) => <li key={c.slug}><Link href={`/watch/${c.slug}`} className="block rounded-lg border bg-card p-3 hover:border-primary">{c.name} <span className="text-xs text-muted-foreground">· {t(`cat.${c.category}` as never)}</span></Link></li>)}</ul> : <p className="text-sm text-muted-foreground">{t('search.none')}</p>}
          </section>
          <section><h2 className="mb-2 font-semibold">{t('search.programmes')}</h2>
            {data.programmes.length ? <ul className="space-y-2">{data.programmes.map((p) => <li key={p.id}><Link href={`/watch/${p.channelSlug}`} className="block rounded-lg border bg-card p-3 hover:border-primary">{p.title} <span className="text-xs text-muted-foreground">· {formatTime(p.startsAt, tz)}</span></Link></li>)}</ul> : <p className="text-sm text-muted-foreground">{t('search.none')}</p>}
          </section>
        </div>
      )}
    </div>
  );
}
