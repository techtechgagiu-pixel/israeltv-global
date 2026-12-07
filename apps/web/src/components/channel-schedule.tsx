'use client';
import { Bell, BellRing } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatTime, ISRAEL_TZ, programmeProgress } from '@israeltv/shared';
import { useI18n } from '@/i18n/provider';
import { useEpg, useSession } from '@/lib/queries';
import { api } from '@/lib/api';
import { usePrefs } from '@/stores/prefs';
import { useClock } from '@/hooks/use-clock';
import { Badge } from './ui/primitives';
import { cn } from '@/lib/utils';
import { useMemo } from 'react';

export function useReminders() {
  const { data: s } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['reminders'], queryFn: () => api<Array<{ programme: { id: string } }>>('/v1/me/reminders'), enabled: !!s?.user });
  const ids = new Set((q.data ?? []).map((r) => r.programme.id));
  const m = useMutation({
    mutationFn: (id: string) => api(`/v1/me/reminders/${id}`, { method: ids.has(id) ? 'DELETE' : 'PUT' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reminders'] }),
  });
  return { enabled: !!s?.user, has: (id: string) => ids.has(id), toggle: (id: string) => { m.mutate(id); if (!ids.has(id) && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); } };
}

export function ChannelSchedule({ slug }: { slug: string }) {
  const { t } = useI18n();
  const { timezone, showIsraelTime } = usePrefs();
  const now = useClock(30_000);
  const [from, to] = useMemo(() => { const f = new Date(); f.setMinutes(0, 0, 0); f.setHours(f.getHours() - 1); return [f, new Date(f.getTime() + 12 * 3600_000)]; }, []);
  const { data = [] } = useEpg(from, to, slug);
  const rem = useReminders();
  if (!data.length) return <p className="text-sm text-muted-foreground">{t('ch.noEpg')}</p>;
  return (
    <ol className="divide-y divide-white/5 rounded-xl border border-white/5 bg-card" data-testid="schedule">
      {data.map((p) => {
        const live = new Date(p.startsAt) <= now && new Date(p.endsAt) > now;
        const future = new Date(p.startsAt) > now;
        return (
          <li key={p.id} className={cn('flex items-start gap-3 p-3', live && 'bg-primary/10')}>
            <div className="w-24 shrink-0 text-sm tabular-nums">
              <div>{formatTime(p.startsAt, timezone)}</div>
              {showIsraelTime && timezone !== ISRAEL_TZ && <div className="text-[11px] text-muted-foreground" title={t('guide.israelTime')}>IL {formatTime(p.startsAt, ISRAEL_TZ)}</div>}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><p className="truncate font-medium">{p.title}</p>{live && <Badge tone="live">{t('ch.live')}</Badge>}</div>
              {p.description && <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}
              {live && <div className="mt-2 h-1 rounded bg-white/10"><div className="h-full rounded bg-primary" style={{ width: `${programmeProgress(p.startsAt, p.endsAt, now) * 100}%` }} /></div>}
            </div>
            {future && rem.enabled && (
              <button type="button" onClick={() => rem.toggle(p.id)} aria-pressed={rem.has(p.id)} aria-label={rem.has(p.id) ? t('guide.reminderSet') : t('guide.remind')} className="rounded p-2 hover:bg-white/10">
                {rem.has(p.id) ? <BellRing className="h-4 w-4 text-primary-text" /> : <Bell className="h-4 w-4" />}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
