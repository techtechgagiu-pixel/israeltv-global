'use client';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/primitives';
import { HealthBadge, PageTitle, useAdmin } from '@/components/admin/kit';

interface Overview { users: { total: number; new7d: number }; subscriptions: { active: number; trialing: number }; channels: { total: number; active: number }; activeViewers: number; openAlerts: number; sourceHealth: Array<{ status: string; n: number }> }
export default function AdminOverview() {
  const { data } = useAdmin<Overview>(['overview'], '/v1/admin/overview');
  const qc = useQueryClient();
  useEffect(() => { // live refresh on health events
    const es = new EventSource('/api/v1/events');
    es.addEventListener('health', () => void qc.invalidateQueries({ queryKey: ['admin', 'overview'] }));
    return () => es.close();
  }, [qc]);
  if (!data) return null;
  const tiles: Array<[string, string | number]> = [['Users', data.users.total], ['New users (7d)', data.users.new7d], ['Active subscriptions', data.subscriptions.active], ['In trial', data.subscriptions.trialing], ['Active channels', `${data.channels.active}/${data.channels.total}`], ['Viewers now', data.activeViewers], ['Open alerts', data.openAlerts]];
  return (
    <div className="space-y-6">
      <PageTitle>Overview</PageTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{tiles.map(([l, v]) => <Card key={l} className="p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="text-2xl font-bold tabular-nums">{v}</p></Card>)}</div>
      <Card className="p-4"><h2 className="mb-2 font-semibold">Source health</h2><div className="flex flex-wrap gap-3">{data.sourceHealth.map((h) => <span key={h.status} className="flex items-center gap-1"><HealthBadge s={h.status} /> {h.n}</span>)}</div></Card>
    </div>
  );
}
