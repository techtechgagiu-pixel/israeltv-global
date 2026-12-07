'use client';
import Link from 'next/link';
import { Heart, Lock, Globe2 } from 'lucide-react';
import { programmeProgress } from '@israeltv/shared';
import { ChannelLogo } from './channel-logo';
import { Badge } from './ui/primitives';
import { localName, useI18n } from '@/i18n/provider';
import { useFavorites } from '@/lib/queries';
import type { ChannelCard as Ch } from '@/lib/types';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import { useClock } from '@/hooks/use-clock';

export function statusKey(s: string): MessageKey { return (`status.${s}` as MessageKey); }

export function ChannelCard({ ch, size = 'md' }: { ch: Ch; size?: 'md' | 'lg' }) {
  const { t, locale } = useI18n();
  const fav = useFavorites();
  const now = useClock(30_000);
  const name = localName(ch.names, ch.name, locale);
  const playable = ch.availability.status === 'playable';
  const prog = ch.epg.now ? programmeProgress(ch.epg.now.startsAt, ch.epg.now.endsAt, now) : null;
  const isFav = fav.isFavorite(ch.id);
  return (
    <div className={cn('group relative shrink-0 snap-start', size === 'lg' ? 'w-72 sm:w-80' : 'w-56 sm:w-64')} data-testid="channel-card" data-slug={ch.slug}>
      <Link href={`/watch/${ch.slug}`} className="block overflow-hidden rounded-xl border border-white/5 bg-card transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 focus-visible:-translate-y-0.5" aria-label={`${name} – ${t(statusKey(ch.availability.status))}`}>
        <div className="relative aspect-video">
          <ChannelLogo name={name} slug={ch.slug} logoUrl={ch.logoUrl} className={cn('absolute inset-0 h-full w-full rounded-none', !playable && 'opacity-50 grayscale-[40%]')} />
          <div className="absolute start-2 top-2 flex gap-1">
            {playable ? <Badge tone="live"><span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-white" />{t('ch.live')}</Badge>
              : <Badge tone="muted">{ch.availability.status === 'plan_required' ? <Lock className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}{t(statusKey(ch.availability.status))}</Badge>}
          </div>
          {prog !== null && <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10"><div className="h-full bg-primary" style={{ width: `${prog * 100}%` }} /></div>}
        </div>
        <div className="space-y-0.5 p-3">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{ch.epg.now ? `${t('ch.now')}: ${ch.epg.now.title}` : ch.languages.map((l) => l.toUpperCase()).join(' · ')}</p>
        </div>
      </Link>
      <button type="button" onClick={() => fav.toggle(ch.id)} aria-pressed={isFav} aria-label={isFav ? t('ch.unfavorite') : t('ch.favorite')}
        className="absolute end-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/50 opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100">
        <Heart className={cn('h-4 w-4', isFav && 'fill-red-500 text-red-500')} />
      </button>
    </div>
  );
}

export function ChannelRow({ title, items, size, id }: { title: string; items: Ch[]; size?: 'md' | 'lg'; id?: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-semibold tracking-tight sm:text-xl">{title}</h2>
      <div className="scrollbar-none -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2" role="list">
        {items.map((c) => <div role="listitem" key={c.id}><ChannelCard ch={c} size={size} /></div>)}
      </div>
    </section>
  );
}
