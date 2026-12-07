'use client';
import { useMemo, useRef, useState, useEffect } from 'react';
import Link from 'next/link';
import { Bell, BellRing, Search } from 'lucide-react';
import { formatTime, ISRAEL_TZ } from '@israeltv/shared';
import { useI18n, localName } from '@/i18n/provider';
import { useChannels, useEpg } from '@/lib/queries';
import { usePrefs } from '@/stores/prefs';
import { useClock } from '@/hooks/use-clock';
import { useReminders } from '@/components/channel-schedule';
import { ChannelLogo } from '@/components/channel-logo';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/switch';
import type { Programme } from '@/lib/types';
import { cn } from '@/lib/utils';

const PX_PER_MIN = 4;
const HOURS = 6;

export default function GuidePage() {
  const { t, locale, dir } = useI18n();
  const { timezone, showIsraelTime, set } = usePrefs();
  const now = useClock(30_000);
  const [day, setDay] = useState(0);
  const [offsetH, setOffsetH] = useState(0);
  const [q, setQ] = useState('');
  const [from, to] = useMemo(() => {
    const f = new Date(); f.setMinutes(0, 0, 0); f.setHours(f.getHours() - 1 + offsetH); f.setDate(f.getDate() + day);
    return [f, new Date(f.getTime() + HOURS * 3600_000)];
  }, [day, offsetH]);
  const { data: channels = [] } = useChannels();
  const { data: progs = [], isLoading } = useEpg(from, to);
  const rem = useReminders();
  const scroller = useRef<HTMLDivElement>(null);
  const byChannel = useMemo(() => {
    const m = new Map<string, Programme[]>();
    for (const p of progs) m.set(p.channelId, [...(m.get(p.channelId) ?? []), p]);
    return m;
  }, [progs]);
  const rows = channels.filter((c) => byChannel.has(c.id) || !q);
  const matches = q.length >= 2 ? progs.filter((p) => p.title.toLowerCase().includes(q.toLowerCase())) : [];
  const xOf = (d: Date | string) => Math.max(0, (new Date(d).getTime() - from.getTime()) / 60000) * PX_PER_MIN;
  const widthOf = (p: Programme) => Math.max(2, Math.min(new Date(p.endsAt).getTime(), to.getTime()) - Math.max(new Date(p.startsAt).getTime(), from.getTime())) / 60000 * PX_PER_MIN;
  const nowX = xOf(now);
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = dir === 'rtl' ? -Math.max(0, nowX - 200) : Math.max(0, nowX - 200); }, [nowX, dir, day, offsetH]);

  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  return (
    <div className="container space-y-4 py-6">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="me-auto text-2xl font-bold">{t('guide.title')}</h1>
        <label className="flex items-center gap-2 text-sm"><Switch checked={showIsraelTime} onCheckedChange={(v) => set({ showIsraelTime: v })} aria-label={t('acc.showIsrael')} />{t('acc.showIsrael')}</label>
        <Select value={day} onChange={(e) => { setDay(Number(e.target.value)); setOffsetH(0); }} aria-label={t('guide.day')}>
          {days.map((d, i) => <option key={i} value={i}>{new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short', timeZone: timezone }).format(d)}</option>)}
        </Select>
        <div className="flex gap-1">
          <Button variant="outline" size="sm" onClick={() => setOffsetH((h) => h - 3)} aria-label="-3h">−3h</Button>
          <Button variant="outline" size="sm" onClick={() => { setDay(0); setOffsetH(0); }}>{t('guide.now')}</Button>
          <Button variant="outline" size="sm" onClick={() => setOffsetH((h) => h + 3)} aria-label="+3h">+3h</Button>
        </div>
        <div className="relative w-full sm:w-72"><Search className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="ps-9" placeholder={t('guide.search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('guide.search')} /></div>
      </div>
      <p className="text-xs text-muted-foreground">{t('guide.localTime')}: {timezone}{showIsraelTime && timezone !== ISRAEL_TZ ? ` · ${t('guide.israelTime')}: ${formatTime(now, ISRAEL_TZ)}` : ''}</p>

      {matches.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label={t('search.programmes')}>
          {matches.slice(0, 10).map((p) => { const ch = channels.find((c) => c.id === p.channelId); return (
            <li key={p.id} className="rounded-lg border bg-card p-3 text-sm"><span className="font-medium">{p.title}</span> · {ch && localName(ch.names, ch.name, locale)} · {formatTime(p.startsAt, timezone)}</li>
          ); })}
        </ul>
      )}

      <div className="overflow-hidden rounded-xl border border-white/5 bg-card" role="grid" aria-label={t('guide.title')} aria-busy={isLoading}>
        <div ref={scroller} className="overflow-x-auto">
          <div style={{ width: HOURS * 60 * PX_PER_MIN + 180 }} className="relative">
            <div className="sticky top-0 z-10 flex border-b border-white/5 bg-card" role="row">
              <div className="sticky start-0 z-20 w-[180px] shrink-0 bg-card" role="columnheader" aria-label={t('guide.title')} />
              <div className="relative h-10 flex-1" role="columnheader" aria-label="Time">
                {Array.from({ length: HOURS * 2 }, (_, i) => { const d = new Date(from.getTime() + i * 30 * 60000); return (
                  <div key={i} className="absolute top-0 h-full border-s border-white/10 ps-2 pt-2 text-xs tabular-nums text-muted-foreground" style={{ insetInlineStart: i * 30 * PX_PER_MIN }}>
                    {formatTime(d, timezone)}{showIsraelTime && timezone !== ISRAEL_TZ && <span className="ms-1">({formatTime(d, ISRAEL_TZ)})</span>}
                  </div>); })}
              </div>
            </div>
            {rows.map((c) => (
              <div key={c.id} className="flex border-b border-white/5" role="row">
                <Link href={`/watch/${c.slug}`} className="sticky start-0 z-10 flex w-[180px] shrink-0 items-center gap-2 bg-card p-2 hover:bg-secondary" role="rowheader">
                  <ChannelLogo name={c.names.en ?? c.name} slug={c.slug} logoUrl={c.logoUrl} className="h-8 w-12 shrink-0" />
                  <span className="truncate text-sm">{localName(c.names, c.name, locale)}</span>
                </Link>
                <div className="relative h-16 flex-1">
                  {(byChannel.get(c.id) ?? []).map((p) => {
                    const live = new Date(p.startsAt) <= now && new Date(p.endsAt) > now;
                    const future = new Date(p.startsAt) > now;
                    return (
                      <div key={p.id} role="gridcell" tabIndex={0} title={`${p.title}\n${p.description ?? ''}`}
                        className={cn('absolute inset-y-1 flex items-center gap-1 overflow-hidden rounded-md border px-2 text-xs focus-visible:z-10', live ? 'border-primary/60 bg-primary/20' : 'border-white/10 bg-secondary/60', q && p.title.toLowerCase().includes(q.toLowerCase()) && 'ring-2 ring-amber-400')}
                        style={{ insetInlineStart: xOf(p.startsAt), width: widthOf(p) - 2 }}>
                        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.title}</span><span className="block truncate text-muted-foreground">{formatTime(p.startsAt, timezone)}–{formatTime(p.endsAt, timezone)}</span></span>
                        {future && rem.enabled && <button type="button" onClick={() => rem.toggle(p.id)} aria-label={t('guide.remind')} aria-pressed={rem.has(p.id)} className="shrink-0 rounded p-1 hover:bg-white/10">{rem.has(p.id) ? <BellRing className="h-3 w-3 text-primary-text" /> : <Bell className="h-3 w-3" />}</button>}
                      </div>
                    );
                  })}
                  {!byChannel.has(c.id) && <div className="absolute inset-0 flex items-center px-3 text-xs text-muted-foreground">{t('ch.noEpg')}</div>}
                </div>
              </div>
            ))}
            {nowX > 0 && nowX < HOURS * 60 * PX_PER_MIN && <div aria-hidden className="pointer-events-none absolute bottom-0 top-0 z-[5] w-0.5 bg-live" style={{ insetInlineStart: 180 + nowX }} />}
          </div>
        </div>
      </div>
      {!isLoading && progs.length === 0 && <p className="text-sm text-muted-foreground">{t('guide.noData')}</p>}
    </div>
  );
}
