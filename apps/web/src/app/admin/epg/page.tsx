'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, Textarea, Badge } from '@/components/ui/primitives';
import { ErrorText, PageTitle, Table, Td, fmt, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface EpgSource { id: string; name: string; url: string; channelMap: Record<string, string>; isEnabled: boolean; rightsNote: string | null; lastImportedAt: string | null; lastStatus: string | null }
export default function AdminEpg() {
  const allowed = useCan(); const w = allowed('epg:write');
  const { data = [] } = useAdmin<EpgSource[]>(['epg'], '/v1/admin/epg/sources');
  const [f, setF] = useState({ name: '', url: '', channelMap: '{}', rightsNote: '' });
  const [result, setResult] = useState<string | null>(null);
  const add = useAdminMutation(() => api('/v1/admin/epg/sources', { method: 'POST', json: { name: f.name, url: f.url, channelMap: JSON.parse(f.channelMap) as Record<string, string>, rightsNote: f.rightsNote || undefined } }), ['epg']);
  const imp = useAdminMutation(async (id: string) => setResult(JSON.stringify(await api(`/v1/admin/epg/sources/${id}/import`, { method: 'POST', json: {} }))), ['epg']);
  const toggle = useAdminMutation((s: EpgSource) => api(`/v1/admin/epg/sources/${s.id}`, { method: 'PATCH', json: { isEnabled: !s.isEnabled } }), ['epg']);
  const del = useAdminMutation((id: string) => api(`/v1/admin/epg/sources/${id}`, { method: 'DELETE' }), ['epg']);
  const upload = useAdminMutation(async (file: File) => setResult(JSON.stringify(await api('/v1/admin/epg/upload', { method: 'POST', body: await file.text(), headers: { 'content-type': 'application/xml' } }))));
  return (
    <div className="space-y-6">
      <PageTitle>EPG sources (XMLTV)</PageTitle>
      <p className="text-sm text-muted-foreground">Import only guides you are permitted to use. The XMLTV <code>channel id</code> is mapped to our slug via the channel map; unmapped channels are matched by slug.</p>
      <Table head={['Name', 'URL', 'Last import', 'Status', '']}>
        {data.map((s) => <tr key={s.id}><Td>{s.name} {!s.isEnabled && <Badge tone="muted">off</Badge>}</Td><Td className="max-w-xs truncate text-xs">{s.url}</Td><Td className="text-xs">{fmt(s.lastImportedAt)}</Td><Td className="text-xs">{s.lastStatus ?? '—'}</Td>
          <Td>{w && <div className="flex gap-1"><Button size="sm" variant="ghost" disabled={imp.isPending} onClick={() => imp.mutate(s.id)}>Import now</Button><Button size="sm" variant="ghost" onClick={() => toggle.mutate(s)}>{s.isEnabled ? 'Disable' : 'Enable'}</Button><Button size="sm" variant="ghost" onClick={() => confirm('Delete EPG source?') && del.mutate(s.id)}>Delete</Button></div>}</Td></tr>)}
      </Table>
      {result && <pre className="rounded bg-muted p-2 text-xs" role="status">{result}</pre>}
      <ErrorText e={add.error ?? imp.error ?? upload.error ?? toggle.error ?? del.error} />
      {w && <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3 p-4"><h2 className="font-semibold">Add XMLTV URL</h2>
          <Field label="Name" id="en"><Input id="en" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="HTTPS URL (host must be in EPG allowlist)" id="eu"><Input id="eu" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <Field label='Channel map JSON {"xmltv-id": "slug"}' id="em"><Textarea id="em" rows={3} value={f.channelMap} onChange={(e) => setF({ ...f, channelMap: e.target.value })} /></Field>
          <Field label="Rights note" id="er"><Input id="er" value={f.rightsNote} onChange={(e) => setF({ ...f, rightsNote: e.target.value })} /></Field>
          <Button onClick={() => add.mutate(undefined)} disabled={!f.name || !f.url}>Add</Button></Card>
        <Card className="space-y-3 p-4"><h2 className="font-semibold">Upload XMLTV file</h2>
          <input type="file" accept=".xml,application/xml,text/xml" aria-label="XMLTV file" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); }} className="text-sm" />
          <p className="text-xs text-muted-foreground">Programmes for channels whose XMLTV id equals a channel slug are imported. Max 20 MB.</p></Card>
      </div>}
    </div>
  );
}
