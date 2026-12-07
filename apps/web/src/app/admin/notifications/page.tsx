'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, Select, Textarea, Badge } from '@/components/ui/primitives';
import { ErrorText, PageTitle, Table, Td, fmt, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface N { id: string; title: string; body: string; audience: string; level: string; isPublished: boolean; createdAt: string }
export default function AdminNotifications() {
  const w = useCan()('notifications:write');
  const { data = [] } = useAdmin<N[]>(['notifications'], '/v1/admin/notifications');
  const [f, setF] = useState({ title: '', body: '', audience: 'all', level: 'info', isPublished: false });
  const add = useAdminMutation(() => api('/v1/admin/notifications', { method: 'POST', json: f }), ['notifications']);
  const pub = useAdminMutation((n: N) => api(`/v1/admin/notifications/${n.id}`, { method: 'PATCH', json: { isPublished: !n.isPublished } }), ['notifications']);
  const del = useAdminMutation((id: string) => api(`/v1/admin/notifications/${id}`, { method: 'DELETE' }), ['notifications']);
  return (
    <div className="space-y-4">
      <PageTitle>In-app notifications</PageTitle>
      <ErrorText e={add.error ?? pub.error ?? del.error} />
      <Table head={['Created', 'Title', 'Audience', 'Level', 'State', '']}>
        {data.map((n) => <tr key={n.id}><Td className="text-xs">{fmt(n.createdAt)}</Td><Td>{n.title}<p className="text-xs text-muted-foreground">{n.body}</p></Td><Td>{n.audience}</Td><Td><Badge tone={n.level === 'critical' ? 'bad' : n.level === 'warning' ? 'warn' : 'default'}>{n.level}</Badge></Td><Td>{n.isPublished ? <Badge tone="ok">published</Badge> : <Badge tone="muted">draft</Badge>}</Td>
          <Td>{w && <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => pub.mutate(n)}>{n.isPublished ? 'Unpublish' : 'Publish'}</Button><Button size="sm" variant="ghost" onClick={() => del.mutate(n.id)}>Delete</Button></div>}</Td></tr>)}
      </Table>
      {w && <Card className="space-y-3 p-4">
        <Field label="Title" id="nt"><Input id="nt" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Body" id="nb"><Textarea id="nb" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <div className="flex gap-3"><Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} aria-label="Audience">{['all', 'premium', 'staff'].map((a) => <option key={a}>{a}</option>)}</Select><Select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} aria-label="Level">{['info', 'warning', 'critical'].map((a) => <option key={a}>{a}</option>)}</Select></div>
        <Button onClick={() => add.mutate(undefined)} disabled={!f.title || !f.body}>Create draft</Button></Card>}
    </div>
  );
}
