'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea, Badge } from '@/components/ui/primitives';
import { Dialog } from '@/components/ui/dialog';
import { ErrorText, PageTitle, Table, Td, csv, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface License { id: string; channelId: string; holder: string; scope: string; territories: string[]; status: string; validFrom: string | null; validUntil: string | null; documentRef: string | null; notes: string | null }
const STATUSES = ['researching', 'negotiating', 'active', 'expired', 'rejected'];
export default function AdminLicenses() {
  const w = useCan()('licenses:write');
  const { data: rows = [] } = useAdmin<Array<{ l: License; channel: string }>>(['licenses'], '/v1/admin/licenses');
  const data = rows.map((r) => r.l);
  const { data: chans = [] } = useAdmin<Array<{ id: string; name: string }>>(['channels'], '/v1/admin/channels');
  const [edit, setEdit] = useState<Partial<License> | null>(null);
  const name = (id: string) => chans.find((c) => c.id === id)?.name ?? id.slice(0, 8);
  return (
    <div>
      <PageTitle actions={w && <Button onClick={() => setEdit({ status: 'researching', territories: [], holder: '', scope: '' })}>New license record</Button>}>License register</PageTitle>
      <Table head={['Channel', 'Holder', 'Status', 'Territories', 'Valid until', 'Notes', '']}>
        {data.map((l) => <tr key={l.id}><Td>{name(l.channelId)}</Td><Td>{l.holder}</Td><Td><Badge tone={l.status === 'active' ? 'ok' : l.status === 'rejected' || l.status === 'expired' ? 'bad' : 'warn'}>{l.status}</Badge></Td><Td>{l.territories.join(', ') || '—'}</Td><Td>{l.validUntil?.slice(0, 10) ?? '—'}</Td><Td className="max-w-sm text-xs text-muted-foreground">{l.notes}</Td><Td>{w && <Button size="sm" variant="ghost" onClick={() => setEdit(l)}>Edit</Button>}</Td></tr>)}
      </Table>
      {edit && <LicenseDialog l={edit} chans={chans} onClose={() => setEdit(null)} />}
    </div>
  );
}
function LicenseDialog({ l, chans, onClose }: { l: Partial<License>; chans: Array<{ id: string; name: string }>; onClose: () => void }) {
  const [f, setF] = useState(l);
  const iso = (d?: string | null) => (d ? new Date(d).toISOString() : null);
  const save = useAdminMutation(async () => {
    const body = { holder: f.holder, scope: f.scope, territories: f.territories, status: f.status, validFrom: iso(f.validFrom), validUntil: iso(f.validUntil), documentRef: f.documentRef || null, notes: f.notes || null };
    await api(f.id ? `/v1/admin/licenses/${f.id}` : '/v1/admin/licenses', { method: f.id ? 'PATCH' : 'POST', json: f.id ? body : { ...body, channelId: f.channelId } }); onClose();
  }, ['licenses']);
  const del = useAdminMutation(async () => { await api(`/v1/admin/licenses/${f.id}`, { method: 'DELETE' }); onClose(); }, ['licenses']);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={f.id ? 'Edit license' : 'New license'}>
      <div className="space-y-3">
        {!f.id && <Field label="Channel" id="lc"><Select id="lc" value={f.channelId ?? ''} onChange={(e) => setF({ ...f, channelId: e.target.value })}><option value="">—</option>{chans.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
        <Field label="Rights holder" id="lh"><Input id="lh" value={f.holder ?? ''} onChange={(e) => setF({ ...f, holder: e.target.value })} /></Field>
        <Field label="Scope" id="ls"><Input id="ls" value={f.scope ?? ''} onChange={(e) => setF({ ...f, scope: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status" id="lst"><Select id="lst" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
          <Field label="Territories (comma)" id="lt"><Input id="lt" value={(f.territories ?? []).join(',')} onChange={(e) => setF({ ...f, territories: csv(e.target.value) })} /></Field>
          <Field label="Valid from" id="lf"><Input id="lf" type="date" value={f.validFrom?.slice(0, 10) ?? ''} onChange={(e) => setF({ ...f, validFrom: e.target.value || null })} /></Field>
          <Field label="Valid until" id="lu"><Input id="lu" type="date" value={f.validUntil?.slice(0, 10) ?? ''} onChange={(e) => setF({ ...f, validUntil: e.target.value || null })} /></Field>
        </div>
        <Field label="Document reference" id="ld"><Input id="ld" value={f.documentRef ?? ''} onChange={(e) => setF({ ...f, documentRef: e.target.value })} /></Field>
        <Field label="Notes" id="ln"><Textarea id="ln" rows={3} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <ErrorText e={save.error ?? del.error} />
        <div className="flex justify-between"><Button onClick={() => save.mutate(undefined)}>Save</Button>{f.id && <Button variant="destructive" onClick={() => confirm('Delete license record?') && del.mutate(undefined)}>Delete</Button>}</div>
      </div>
    </Dialog>
  );
}
