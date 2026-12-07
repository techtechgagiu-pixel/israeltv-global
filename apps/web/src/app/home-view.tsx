'use client';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Play } from 'lucide-react';
import { ChannelRow } from '@/components/channel-card';
import { ChannelLogo } from '@/components/channel-logo';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { localName, useI18n } from '@/i18n/provider';
import { useFavorites, useHome, useSession } from '@/lib/queries';
import { usePrefs } from '@/stores/prefs';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ChannelCard } from '@/lib/types';

export function HomeView() {
  const { t, locale } = useI18n();
  const { data, isLoading, error, refetch } = useHome();
  const { data: session } = useSession();
  const fav = useFavorites();
  const recent = usePrefs((s) => s.recent);
  const history = useQuery({ queryKey: ['history'], queryFn: () => api<Array<{ channelId: string }>>('/v1/me/history'), enabled: !!session?.user });
  const recs = useQuery({ queryKey: ['recs'], queryFn: () => api<Array<{ channelId: string }>>('/v1/me/recommendations'), enabled: !!session?.user });

  if (isLoading) return <div className="container space-y-8 py-8"><Skeleton className="h-72 w-full" />{[0, 1].map((i) => <div key={i} className="flex gap-4">{[0, 1, 2, 3].map((j) => <Skeleton key={j} className="h-40 w-64" />)}</div>)}</div>;
  if (error || !data) return <div className="container py-16 text-center"><p className="mb-4">{t('common.error')}</p><Button onClick={() => void refetch()}>{t('common.retry')}</Button></div>;

  const all = [...data.liveNow, ...Object.values(data.rows).flat()];
  const byId = new Map(all.map((c) => [c.id, c]));
  const bySlug = new Map(all.map((c) => [c.slug, c]));
  const pick = (ids: string[]) => ids.map((i) => byId.get(i)).filter(Boolean) as ChannelCard[];
  const hero = data.featured.find((c) => c.availability.status === 'playable') ?? data.liveNow[0];
  const continueWatching = session?.user ? pick((history.data ?? []).map((h) => h.channelId)) : (recent.map((s) => bySlug.get(s)).filter(Boolean) as ChannelCard[]);

  return (
    <div className="container space-y-10 py-6">
      {hero && (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="relative overflow-hidden rounded-2xl border border-white/5 bg-gradient-to-br from-primary/25 via-card to-background p-6 sm:p-10">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <ChannelLogo name={hero.names.en ?? hero.name} slug={hero.slug} logoUrl={hero.logoUrl} className="h-24 w-40 shrink-0 sm:h-32 sm:w-56" />
            <div className="space-y-3">
              <p className="text-sm uppercase tracking-widest text-primary-text">{t('home.featured')}</p>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{localName(hero.names, hero.name, locale)}</h1>
              <p className="max-w-2xl text-muted-foreground">{hero.epg.now ? `${t('ch.now')}: ${hero.epg.now.title}` : hero.description[locale] ?? hero.description.en ?? t('app.tagline')}</p>
              <Button asChild size="lg"><Link href={`/watch/${hero.slug}`}><Play className="h-5 w-5" />{t('ch.watch')}</Link></Button>
            </div>
          </div>
        </motion.section>
      )}
      <ChannelRow id="r-live" title={t('home.liveNow')} items={data.liveNow} size="lg" />
      <ChannelRow id="r-cont" title={t('home.continue')} items={continueWatching} />
      <ChannelRow id="r-fav" title={t('home.favorites')} items={pick(fav.ids)} />
      <ChannelRow id="r-rec" title={t('home.recommended')} items={pick((recs.data ?? []).map((r) => r.channelId))} />
      <ChannelRow id="r-feat" title={t('home.featured')} items={data.featured} />
      <ChannelRow id="r-most" title={t('home.mostWatched')} items={data.mostWatched} />
      <ChannelRow id="r-news" title={t('cat.news')} items={data.rows.news ?? []} />
      <ChannelRow id="r-sports" title={t('cat.sports')} items={data.rows.sports ?? []} />
      <ChannelRow id="r-ent" title={t('cat.entertainment')} items={data.rows.entertainment ?? []} />
      <ChannelRow id="r-movies" title={t('cat.movies')} items={data.rows.movies ?? []} />
      <ChannelRow id="r-kids" title={t('cat.kids')} items={[...(data.rows.kids ?? []), ...(data.rows.education ?? [])]} />
      <ChannelRow id="r-music" title={t('cat.music')} items={data.rows.music ?? []} />
      <ChannelRow id="r-radio" title={t('cat.radio')} items={data.rows.radio ?? []} />
      <ChannelRow id="r-parl" title={t('cat.parliament')} items={data.rows.parliament ?? []} />
      <ChannelRow id="r-intl" title={t('cat.international')} items={data.rows.international ?? []} />
      <ChannelRow id="r-demo" title={t('cat.demo')} items={data.rows.demo ?? []} />
    </div>
  );
}
