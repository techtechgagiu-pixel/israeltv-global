'use client';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge, Select } from '@/components/ui/primitives';
import { Dialog } from '@/components/ui/dialog';
import { ErrorText, HealthBadge, PageTitle, Table, Td, fmt, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface Row { s: { id: string; label: string; type: string; healthStatus: string; lastCheckedAt: string | null; lastLatencyMs: number | null; lastError: string | null; consecutiveFailures: number; isEnabled: boolean; monitor: boolean }; channel: string; slug: string }
interface Alert { id: string; kind: string; message: string; acknowledgedAt: string | null; createdAt: string }
interface Check { id: string; status: string; httpStatus: number | null; latencyMs: number | null; details: Record<string, unknown>; createdAt: string }
export default function AdminHealth() {
  const allowed = useCan(); const qc = useQueryClient();
  const { data: rows = [] } = useAdmin<Row[]>(['health'], '/v1/admin/health');
  const { data: alerts = [] } = useAdmin<Alert[]>(['alerts'], '/v1/admin/alerts');
  const [filter, setFilter] = useState('monitored');
  const [hist, setHist] = useState<Row | null>(null);
  const { data: history = [] } = useAdmin<Check[]>(['history', hist?.s.id], `/v1/admin/health/${hist?.s.id}/history`, !!hist);
  const ack = useAdminMutation((id: string) => api(`/v1/admin/alerts/${id}/ack`, { method: 'POST', json: {} }), ['alerts']);
  const check = useAdminMutation((id: string) => api(`/v1/admin/sources/${id}/check`, { method: 'POST', json: {} }), ['health']);
  useEffect(() => { const es = new EventSource('/api/v1/events'); es.addEventListener('health', () => { void qc.invalidateQueries({ queryKey: ['admin', 'health'] }); void qc.invalidateQueries({ queryKey: ['admin', 'alerts'] }); }); return () => es.close(); }, [qc]);
  const shown = rows.filter((r) => filter === 'all' || (filter === 'monitored' ? r.s.monitor : r.s.healthStatus !== 'online'));
  return (
    <div className="space-y-6">
      <PageTitle actions={<Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter"><option value="monitored">Monitored</option><option value="problems">Not online</option><option value="all">All</option></Select>}>Health monitor</PageTitle>
      <ErrorText e={check.error ?? ack.error} />
      <Table head={['Channel', 'Source', 'Status', 'Latency', 'Fails', 'Last check', '']}>
        {shown.map((r) => <tr key={r.s.id}><Td>{r.channel}</Td><Td>{r.s.label} <span className="text-xs text-muted-foreground">{r.s.type}</span>{r.s.lastError && <p className="max-w-xs truncate text-xs text-destructive" title={r.s.lastError}>{r.s.lastError}</p>}</Td><Td><HealthBadge s={r.s.healthStatus} /></Td><Td className="tabular-nums">{r.s.lastLatencyMs ?? '—'} ms</Td><Td>{r.s.consecutiveFailures}</Td><Td className="text-xs">{fmt(r.s.lastCheckedAt)}</Td>
          <Td><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setHist(r)}>History</Button>{allowed('sources:write') && <Button size="sm" variant="ghost" disabled={check.isPending} onClick={() => check.mutate(r.s.id)}>Check</Button>}</div></Td></tr>)}
      </Table>
      <h2 className="font-semibold">Alerts</h2>
      <Table head={['When', 'Kind', 'Message', '']}>
        {alerts.map((a) => <tr key={a.id} className={a.acknowledgedAt ? 'opacity-60' : ''}><Td className="text-xs">{fmt(a.createdAt)}</Td><Td><Badge tone={a.kind.includes('offline') ? 'bad' : 'warn'}>{a.kind}</Badge></Td><Td>{a.message}</Td><Td>{!a.acknowledgedAt && <Button size="sm" variant="outline" onClick={() => ack.mutate(a.id)}>Acknowledge</Button>}</Td></tr>)}
      </Table>
      {hist && <Dialog open onOpenChange={(o) => !o && setHist(null)} title={`${hist.channel} · ${hist.s.label}`} className="max-w-2xl">
        <Table head={['When', 'Status', 'HTTP', 'Latency', 'Details']}>{history.map((h) => <tr key={h.id}><Td className="text-xs">{fmt(h.createdAt)}</Td><Td><HealthBadge s={h.status} /></Td><Td>{h.httpStatus ?? '—'}</Td><Td>{h.latencyMs ?? '—'}</Td><Td><code className="text-[10px]">{JSON.stringify(h.details).slice(0, 140)}</code></Td></tr>)}</Table>
      </Dialog>}
    </div>
  );
}
