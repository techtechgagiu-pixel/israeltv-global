'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Volume2, X } from 'lucide-react';
import { useQueries } from '@tanstack/react-query';
import { useI18n, localName } from '@/i18n/provider';
import { useChannels, useSession } from '@/lib/queries';
import { api } from '@/lib/api';
import { Player } from '@/components/player/player';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/primitives';
import { maxConcurrentStreams } from '@/player/policy';
import type { ChannelDetail } from '@/lib/types';
import { cn } from '@/lib/utils';

type Layout = 1 | 2 | 4 | 'pip';
export default function MultiViewPage() {
  const { t, locale } = useI18n();
  const { data: session } = useSession();
  const { data: channels = [] } = useChannels();
  const eligible = channels.filter((c) => c.availability.status === 'playable' && c.allowMultiview);
  const [layout, setLayout] = useState<Layout>(2);
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null, null]);
  const [audio, setAudio] = useState(0);
  const [deviceMax, setDeviceMax] = useState(1);
  const planMax = session?.limits?.maxMultiview ?? 1;
  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    setDeviceMax(maxConcurrentStreams({ cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, mobile: /Mobi|Android/i.test(nav.userAgent), planMax: 4 }));
  }, []);
  const limit = Math.min(deviceMax, planMax);
  const count = layout === 'pip' ? 2 : layout;
  const allowed = Math.min(count, limit);
  useEffect(() => { // prefill
    if (eligible.length && slots.every((s) => !s)) setSlots((s) => s.map((_, i) => eligible[i]?.slug ?? null));
  }, [eligible, slots]);
  const active = useMemo(() => slots.slice(0, allowed), [slots, allowed]);
  const details = useQueries({ queries: active.map((slug) => ({ queryKey: ['channel', slug], queryFn: () => api<ChannelDetail>(`/v1/channels/${slug}`), enabled: !!slug })) });

  return (
    <div className="container space-y-4 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="me-auto text-2xl font-bold">{t('mv.title')}</h1>
        <div role="radiogroup" aria-label={t('mv.layout')} className="flex gap-1">
          {([[1, t('mv.single')], [2, t('mv.two')], [4, t('mv.four')], ['pip', t('mv.pip')]] as const).map(([v, label]) => (
            <Button key={String(v)} size="sm" variant={layout === v ? 'default' : 'outline'} role="radio" aria-checked={layout === v} onClick={() => setLayout(v)}>{label}</Button>
          ))}
        </div>
      </div>
      {count > limit && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t('mv.limited', { n: limit })} {planMax < 2 && <><Link href="/plans" className="text-primary-text underline">{t('mv.premium')}</Link></>}</p>}
      <div className={cn('relative grid gap-2', layout === 2 && 'md:grid-cols-2', layout === 4 && 'grid-cols-1 md:grid-cols-2')}>
        {active.map((slug, i) => {
          const d = details[i]?.data;
          const pip = layout === 'pip' && i === 1;
          return (
            <div key={i} className={cn('overflow-hidden rounded-xl border bg-black', audio === i ? 'border-primary ring-2 ring-primary/50' : 'border-white/10', pip && 'absolute bottom-4 end-4 z-10 w-1/3 min-w-48 shadow-2xl')} data-testid="mv-slot">
              <div className="flex items-center gap-2 bg-card px-2 py-1.5">
                <Select className="h-8 flex-1 text-xs" value={slug ?? ''} aria-label={t('mv.add')} onChange={(e) => setSlots((s) => s.map((x, j) => (j === i ? e.target.value || null : x)))}>
                  <option value="">{t('mv.add')}</option>
                  {eligible.map((c) => <option key={c.id} value={c.slug}>{localName(c.names, c.name, locale)}</option>)}
                </Select>
                <Button size="sm" variant={audio === i ? 'default' : 'ghost'} onClick={() => setAudio(i)} aria-pressed={audio === i} aria-label={t('mv.activeAudio')}><Volume2 className="h-4 w-4" /></Button>
                {slug && <Button size="sm" variant="ghost" aria-label={t('common.close')} onClick={() => setSlots((s) => s.map((x, j) => (j === i ? null : x)))}><X className="h-4 w-4" /></Button>}
              </div>
              {d && d.availability.sources.length > 0
                ? <Player key={`${i}-${d.id}`} channelId={d.id} title={localName(d.names, d.name, locale)} sources={d.availability.sources} muted={audio !== i} compact controls={audio === i} />
                : <div className="grid aspect-video place-items-center text-sm text-muted-foreground">{t('mv.add')}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
