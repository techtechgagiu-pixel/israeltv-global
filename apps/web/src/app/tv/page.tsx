'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n, localName } from '@/i18n/provider';
import { useChannel, useChannels } from '@/lib/queries';
import { usePrefs } from '@/stores/prefs';
import { Player } from '@/components/player/player';
import { ChannelLogo } from '@/components/channel-logo';
import { Unavailable } from '@/components/unavailable';
import { statusKey } from '@/components/channel-card';
import { cn } from '@/lib/utils';

/** 10-foot UI: large focusable tiles, spatial arrow-key / remote navigation, Back to exit player. */
export default function TvMode() {
  const { t, locale, dir } = useI18n();
  const router = useRouter();
  const set = usePrefs((s) => s.set);
  const { data: channels = [] } = useChannels();
  const [focus, setFocus] = useState(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const { data: ch } = useChannel(playing);
  useEffect(() => { set({ tvMode: true }); return () => set({ tvMode: false }); }, [set]);
  const cols = () => { const el = grid.current; if (!el) return 4; return getComputedStyle(el).gridTemplateColumns.split(' ').length; };
  useEffect(() => { grid.current?.querySelectorAll<HTMLButtonElement>('button[data-idx]')[focus]?.focus(); }, [focus, playing]);

  const onKey = useCallback((e: KeyboardEvent) => {
    const back = e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack';
    if (playing) {
      if (back) { e.preventDefault(); setPlaying(null); }
      if (e.key === 'ChannelUp' || e.key === 'PageUp' || e.key === 'ArrowUp' && e.ctrlKey) { const i = Math.max(0, focus - 1); setFocus(i); setPlaying(channels[i]?.slug ?? null); }
      if (e.key === 'ChannelDown' || e.key === 'PageDown') { const i = Math.min(channels.length - 1, focus + 1); setFocus(i); setPlaying(channels[i]?.slug ?? null); }
      return;
    }
    const c = cols(); const n = channels.length;
    const fwd = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const bwd = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let next = focus;
    if (e.key === fwd) next = Math.min(n - 1, focus + 1);
    else if (e.key === bwd) next = Math.max(0, focus - 1);
    else if (e.key === 'ArrowDown') next = Math.min(n - 1, focus + c);
    else if (e.key === 'ArrowUp') next = Math.max(0, focus - c);
    else if (back) { e.preventDefault(); router.push('/'); return; }
    else return;
    e.preventDefault(); setFocus(next);
  }, [playing, focus, channels, dir, router]);
  useEffect(() => { window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); }, [onKey]);

  if (playing && ch) {
    const name = localName(ch.names, ch.name, locale);
    return (
      <div className="fixed inset-0 z-50 bg-black" data-testid="tv-player">
        {ch.availability.sources.length ? <Player key={ch.id} channelId={ch.id} title={name} subtitle={ch.epg.now?.title} sources={ch.availability.sources} className="h-full" /> : <Unavailable status={ch.availability.status} officialWebsite={ch.officialWebsite} name={name} />}
        <p className="absolute start-4 top-4 rounded bg-black/60 px-3 py-1 text-sm">{t('tv.hint')}</p>
      </div>
    );
  }
  return (
    <div className="container py-8">
      <div className="mb-6 flex items-center justify-between"><h1 className="text-3xl font-bold">{t('nav.tv')}</h1><p className="text-muted-foreground">{t('tv.hint')}</p></div>
      <div ref={grid} className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" data-testid="tv-grid">
        {channels.map((c, i) => (
          <button key={c.id} data-idx={i} onFocus={() => setFocus(i)} onClick={() => setPlaying(c.slug)}
            className={cn('rounded-2xl border-2 border-transparent bg-card p-3 text-start transition focus:scale-105 focus:border-primary focus:outline-none', c.availability.status !== 'playable' && 'opacity-60')}>
            <ChannelLogo name={c.names.en ?? c.name} slug={c.slug} logoUrl={c.logoUrl} className="aspect-video w-full" />
            <p className="mt-3 truncate text-lg font-semibold">{localName(c.names, c.name, locale)}</p>
            <p className="truncate text-sm text-muted-foreground">{c.epg.now?.title ?? t(statusKey(c.availability.status))}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
