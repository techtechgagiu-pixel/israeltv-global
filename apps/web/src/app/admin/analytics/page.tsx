'use client';
import { useState } from 'react';
import { Card, Select } from '@/components/ui/primitives';
import { PageTitle, Table, Td, useAdmin } from '@/components/admin/kit';

type Row = Record<string, string | number | null>;
interface A { perChannel: Row[]; perDay: Row[]; topErrors: Row[] }
export default function AdminAnalytics() {
  const [days, setDays] = useState(7);
  const { data } = useAdmin<A>(['analytics', days], `/v1/admin/analytics/playback?days=${days}`);
  const max = Math.max(1, ...(data?.perDay ?? []).map((d) => Number(d.starts)));
  return (
    <div className="space-y-6">
      <PageTitle actions={<Select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">{[1, 7, 30, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}</Select>}>Playback analytics</PageTitle>
      <p className="text-xs text-muted-foreground">Real client telemetry (start, heartbeat, stall, error). No synthetic data; empty means no playback was recorded.</p>
      <Card className="p-4"><h2 className="mb-3 font-semibold">Starts per day</h2>
        <div className="flex h-32 items-end gap-1" role="img" aria-label="Starts per day bar chart">{(data?.perDay ?? []).map((d) => <div key={String(d.day)} className="flex-1 rounded-t bg-primary" style={{ height: `${(Number(d.starts) / max) * 100}%` }} title={`${String(d.day).slice(0, 10)}: ${d.starts} starts, ${d.viewers} viewers, ${d.errors} errors`} />)}</div></Card>
      <Table head={['Channel', 'Starts', 'Errors', 'Stalls', 'Avg startup', 'p95 startup', 'Avg kbps', 'Dropped', 'Latency', 'Watch h']}>
        {(data?.perChannel ?? []).map((r) => <tr key={String(r.slug)}><Td>{r.name}</Td><Td>{r.starts}</Td><Td>{r.errors}</Td><Td>{r.stalls}</Td><Td>{r.avg_startup_ms ?? '—'} ms</Td><Td>{r.p95_startup_ms ?? '—'} ms</Td><Td>{r.avg_bitrate_kbps ?? '—'}</Td><Td>{r.dropped_frames}</Td><Td>{r.avg_live_latency_ms ?? '—'}</Td><Td>{(Number(r.watched_seconds) / 3600).toFixed(1)}</Td></tr>)}
      </Table>
      <h2 className="font-semibold">Top errors</h2>
      <Table head={['Code', 'Count']}>{(data?.topErrors ?? []).map((e) => <tr key={String(e.error_code)}><Td><code>{e.error_code ?? 'unknown'}</code></Td><Td>{e.n}</Td></tr>)}</Table>
    </div>
  );
}
