'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChannelCard, ChannelDetail } from '@/lib/types';
import { Heart, ExternalLink } from 'lucide-react';
import { Player } from '@/components/player/player';
import { Unavailable } from '@/components/unavailable';
import { ChannelLogo } from '@/components/channel-logo';
import { ChannelSchedule } from '@/components/channel-schedule';
import { statusKey } from '@/components/channel-card';
import { Badge, Input, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { localName, useI18n } from '@/i18n/provider';
import { useChannel, useChannels, useFavorites } from '@/lib/queries';
import { usePrefs } from '@/stores/prefs';
import { cn } from '@/lib/utils';

export function WatchView({ initialSlug, initialChannel, initialChannels }: { initialSlug: string; initialChannel?: ChannelDetail | null; initialChannels?: ChannelCard[] | null }) {
  const { t, locale } = useI18n();
  const [slug, setSlug] = useState(initialSlug);
  const [filter, setFilter] = useState('');
  const { data: list = [] } = useChannels(initialChannels);
  const { data: ch, isLoading, error } = useChannel(slug, initialChannel);
  const fav = useFavorites();
  const pushRecent = usePrefs((s) => s.pushRecent);
  const listRef = useRef<HTMLUListElement>(null);

  // Switch channel without a page reload: update URL in place.
  const go = useCallback((s: string) => { setSlug(s); window.history.replaceState(null, '', `/watch/${s}`); }, []);
  useEffect(() => { pushRecent(slug); document.title = `${ch ? localName(ch.names, ch.name, locale) : slug} · IsraelTV Global`; }, [slug, ch, locale, pushRecent]);
  useEffect(() => { listRef.current?.querySelector(`[data-slug="${slug}"]`)?.scrollIntoView({ block: 'nearest' }); }, [slug, list.length]);

  const playableList = useMemo(() => list.filter((c) => c.availability.status === 'playable'), [list]);
  const step = useCallback((d: number) => {
    const src = playableList.length ? playableList : list;
    const i = src.findIndex((c) => c.slug === slug);
    const next = src[(i + d + src.length) % src.length];
    if (next) go(next.slug);
  }, [playableList, list, slug, go]);

  const shown = list.filter((c) => !filter || localName(c.names, c.name, locale).toLowerCase().includes(filter.toLowerCase()) || c.name.toLowerCase().includes(filter.toLowerCase()));
  const name = ch ? localName(ch.names, ch.name, locale) : '';

  return (
    <div className="container grid gap-6 py-4 lg:grid-cols-[1fr_340px] lg:grid-rows-[auto_1fr]">
      <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
        <div className="overflow-hidden rounded-xl border border-white/5 shadow-2xl shadow-black/50">
          {isLoading && <Skeleton className="aspect-video w-full rounded-none" />}
          {error && <div className="grid aspect-video place-items-center">{t('common.error')}</div>}
          {ch && (ch.availability.sources.length > 0
            ? <Player key={ch.id} channelId={ch.id} title={name} subtitle={ch.epg.now?.title} sources={ch.availability.sources} onPrev={() => step(-1)} onNext={() => step(1)} />
            : <Unavailable status={ch.availability.status} officialWebsite={ch.officialWebsite} name={name} />)}
        </div>
        {isLoading && <Skeleton className="h-24 w-full" />}
        {ch && (
          <div className="flex min-h-24 flex-wrap items-start gap-4">
            <ChannelLogo name={name} slug={ch.slug} logoUrl={ch.logoUrl} className="h-14 w-24" />
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-2xl font-bold">{name}</h1>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge tone={ch.availability.status === 'playable' ? 'ok' : 'muted'}>{t(statusKey(ch.availability.status))}</Badge>
                {ch.languages.map((l) => <Badge key={l} tone="muted">{l}</Badge>)}
                <Badge tone="muted">{t(`cat.${ch.category}` as never)}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{ch.description[locale] ?? ch.description.en ?? ''}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => fav.toggle(ch.id)} aria-pressed={fav.isFavorite(ch.id)}><Heart className={cn('h-4 w-4', fav.isFavorite(ch.id) && 'fill-red-500 text-red-500')} />{fav.isFavorite(ch.id) ? t('ch.unfavorite') : t('ch.favorite')}</Button>
              {ch.officialWebsite && <Button variant="ghost" asChild><a href={ch.officialWebsite} target="_blank" rel="noopener noreferrer">{t('ch.officialSite')}<ExternalLink className="h-4 w-4" /></a></Button>}
            </div>
          </div>
        )}
      </div>

      <aside aria-label={t('ch.channels')} className="lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-[calc(100vh-6rem)]">
        <div className="flex h-full flex-col rounded-xl border border-white/5 bg-card">
          <div className="border-b border-white/5 p-3"><Input placeholder={t('nav.search')} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('nav.search')} /></div>
          <ul ref={listRef} className="flex-1 overflow-y-auto p-2 max-lg:max-h-96" data-testid="channel-list">
            {shown.map((c) => {
              const active = c.slug === slug;
              const playable = c.availability.status === 'playable';
              return (
                <li key={c.id}>
                  <button type="button" data-slug={c.slug} onClick={() => go(c.slug)} aria-current={active ? 'true' : undefined}
                    className={cn('flex w-full items-center gap-3 rounded-lg p-2 text-start hover:bg-white/5', active && 'bg-primary/15 ring-1 ring-primary/40')}>
                    <ChannelLogo name={localName(c.names, c.name, locale)} slug={c.slug} logoUrl={c.logoUrl} className={cn('h-10 w-16 shrink-0', !playable && 'opacity-50')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{localName(c.names, c.name, locale)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{c.epg.now?.title ?? t(statusKey(c.availability.status))}</span>
                    </span>
                    {playable && <span className="h-2 w-2 shrink-0 rounded-full bg-live" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>
      <section className="min-w-0 space-y-2 lg:col-start-1 lg:row-start-2"><h2 className="font-semibold">{t('guide.title')}</h2><ChannelSchedule slug={slug} /></section>
    </div>
  );
}
