'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/switch';
import { ErrorText, PageTitle, Table, Td, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface Flag { key: string; enabled: boolean; description: string; rolloutPercent: number }
export default function AdminFlags() {
  const w = useCan()('flags:write');
  const { data = [] } = useAdmin<Flag[]>(['flags'], '/v1/admin/flags');
  const put = useAdminMutation((f: Flag) => api(`/v1/admin/flags/${f.key}`, { method: 'PUT', json: f }), ['flags']);
  const [n, setN] = useState<Flag>({ key: '', enabled: false, description: '', rolloutPercent: 100 });
  return (
    <div className="space-y-4">
      <PageTitle>Feature flags</PageTitle>
      <ErrorText e={put.error} />
      <Table head={['Key', 'Description', 'Rollout %', 'Enabled']}>
        {data.map((f) => <tr key={f.key}><Td><code>{f.key}</code></Td><Td>{f.description}</Td>
          <Td>{w ? <Input type="number" min={0} max={100} className="h-8 w-20" defaultValue={f.rolloutPercent} aria-label={`${f.key} rollout`} onBlur={(e) => Number(e.target.value) !== f.rolloutPercent && put.mutate({ ...f, rolloutPercent: Number(e.target.value) })} /> : f.rolloutPercent}</Td>
          <Td><Switch checked={f.enabled} disabled={!w} aria-label={`Toggle ${f.key}`} onCheckedChange={(v) => put.mutate({ ...f, enabled: v })} /></Td></tr>)}
      </Table>
      {w && <Card className="flex flex-wrap items-end gap-2 p-4"><Input placeholder="key" value={n.key} onChange={(e) => setN({ ...n, key: e.target.value })} aria-label="Flag key" className="w-40" /><Input placeholder="description" value={n.description} onChange={(e) => setN({ ...n, description: e.target.value })} aria-label="Flag description" className="flex-1" /><Button onClick={() => put.mutate(n)} disabled={!n.key}>Add flag</Button></Card>}
    </div>
  );
}
