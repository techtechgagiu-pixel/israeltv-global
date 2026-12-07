'use client';
import { useState } from 'react';
import { CATEGORIES, PLAN_CODES, RIGHTS_STATUSES, SOURCE_TYPES, PLAYABLE_RIGHTS } from '@israeltv/shared';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, Select, Textarea, Badge } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/switch';
import { Dialog } from '@/components/ui/dialog';
import { ErrorText, HealthBadge, PageTitle, csv, fmt, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface Source { id: string; channelId: string; label: string; type: string; url: string; priority: number; rightsStatus: string; drm: string; allowedRegions: string[]; blockedRegions: string[]; requiresAuth: boolean; isEnabled: boolean; monitor: boolean; notes: string | null; healthStatus: string; lastCheckedAt: string | null; lastLatencyMs: number | null; lastError: string | null }
interface Channel { id: string; slug: string; name: string; names: Record<string, string>; description: Record<string, string>; category: string; languages: string[]; country: string; officialWebsite: string | null; sortOrder: number; isFeatured: boolean; isActive: boolean; minPlan: string; researchNotes?: string | null; sources: Source[]; licenses: Array<{ id: string; status: string; holder: string }> }

export default function AdminChannels() {
  const allowed = useCan();
  const { data = [] } = useAdmin<Channel[]>(['channels'], '/v1/admin/channels');
  const [q, setQ] = useState('');
  const [editCh, setEditCh] = useState<Partial<Channel> | null>(null);
  const [editSrc, setEditSrc] = useState<Partial<Source> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const check = useAdminMutation((id: string) => api(`/v1/admin/sources/${id}/check`, { method: 'POST', json: {} }), ['channels']);
  const del = useAdminMutation((id: string) => api(`/v1/admin/sources/${id}`, { method: 'DELETE' }), ['channels']);
  const list = data.filter((c) => !q || `${c.name} ${c.slug}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <PageTitle actions={allowed('channels:write') && <Button onClick={() => setEditCh({ category: 'news', languages: ['he'], country: 'IL', minPlan: 'free', isActive: true, isFeatured: false, sortOrder: 1000, names: {}, description: {} })}>New channel</Button>}>Channels & sources</PageTitle>
      <Input className="mb-3 max-w-xs" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter channels" />
      <ErrorText e={check.error ?? del.error} />
      <div className="space-y-2">
        {list.map((c) => (
          <Card key={c.id} className="p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button className="flex-1 text-start font-medium" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>{c.name} <span className="text-xs text-muted-foreground">/{c.slug} · {c.category} · min {c.minPlan}</span></button>
              {!c.isActive && <Badge tone="muted">inactive</Badge>}{c.isFeatured && <Badge>featured</Badge>}
              <Badge tone={c.sources.some((s) => s.isEnabled) ? 'ok' : 'muted'}>{c.sources.filter((s) => s.isEnabled).length}/{c.sources.length} sources</Badge>
              {c.licenses.map((l) => <Badge key={l.id} tone={l.status === 'active' ? 'ok' : 'warn'}>license: {l.status}</Badge>)}
              {allowed('channels:write') && <Button size="sm" variant="outline" onClick={() => setEditCh(c)}>Edit</Button>}
            </div>
            {open === c.id && (
              <div className="mt-3 space-y-2 border-t pt-3">
                {c.researchNotes && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{c.researchNotes}</p>}
                {c.sources.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-md bg-muted/40 p-2 text-sm">
                    <span className="font-medium">{s.label}</span><Badge>{s.type}</Badge><Badge tone={(PLAYABLE_RIGHTS as readonly string[]).includes(s.rightsStatus) ? 'ok' : 'warn'}>{s.rightsStatus}</Badge>
                    <HealthBadge s={s.healthStatus} /><span className="text-xs text-muted-foreground">p{s.priority} · {s.lastLatencyMs ?? '—'} ms · {fmt(s.lastCheckedAt)}</span>
                    {!s.isEnabled && <Badge tone="muted">disabled</Badge>}
                    {s.lastError && <span className="w-full truncate text-xs text-destructive" title={s.lastError}>{s.lastError}</span>}
                    {allowed('sources:write') && <span className="ms-auto flex gap-1">
                      <Button size="sm" variant="ghost" disabled={check.isPending} onClick={() => check.mutate(s.id)}>Check now</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditSrc(s)}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => confirm(`Delete source "${s.label}"?`) && del.mutate(s.id)}>Delete</Button></span>}
                  </div>
                ))}
                {allowed('sources:write') && <Button size="sm" variant="secondary" onClick={() => setEditSrc({ channelId: c.id, type: 'hls', priority: 100, rightsStatus: 'unconfirmed', drm: 'none', allowedRegions: [], blockedRegions: [], requiresAuth: false, isEnabled: false, monitor: true })}>Add source</Button>}
              </div>
            )}
          </Card>
        ))}
      </div>
      {editCh && <ChannelDialog ch={editCh} onClose={() => setEditCh(null)} />}
      {editSrc && <SourceDialog src={editSrc} onClose={() => setEditSrc(null)} />}
    </div>
  );
}

function ChannelDialog({ ch, onClose }: { ch: Partial<Channel>; onClose: () => void }) {
  const [f, setF] = useState(ch);
  const [names, setNames] = useState(JSON.stringify(ch.names ?? {}, null, 1));
  const save = useAdminMutation(async () => {
    const body = { slug: f.slug, name: f.name, names: JSON.parse(names || '{}') as Record<string, string>, description: f.description ?? {}, category: f.category, languages: f.languages, country: f.country, officialWebsite: f.officialWebsite || null, sortOrder: Number(f.sortOrder), isFeatured: f.isFeatured, isActive: f.isActive, minPlan: f.minPlan };
    await api(f.id ? `/v1/admin/channels/${f.id}` : '/v1/admin/channels', { method: f.id ? 'PATCH' : 'POST', json: body });
    onClose();
  }, ['channels']);
  const remove = useAdminMutation(async () => { await api(`/v1/admin/channels/${f.id}`, { method: 'DELETE' }); onClose(); }, ['channels']);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={f.id ? `Edit ${f.name}` : 'New channel'}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" id="cn"><Input id="cn" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Slug" id="cs"><Input id="cs" value={f.slug ?? ''} onChange={(e) => setF({ ...f, slug: e.target.value })} /></Field>
          <Field label="Category" id="cc"><Select id="cc" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Minimum plan" id="cp"><Select id="cp" value={f.minPlan} onChange={(e) => setF({ ...f, minPlan: e.target.value })}>{PLAN_CODES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Languages (comma)" id="cl"><Input id="cl" value={(f.languages ?? []).join(',')} onChange={(e) => setF({ ...f, languages: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>
          <Field label="Sort order" id="co"><Input id="co" type="number" value={f.sortOrder ?? 1000} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Official website (https)" id="cw"><Input id="cw" value={f.officialWebsite ?? ''} onChange={(e) => setF({ ...f, officialWebsite: e.target.value })} /></Field>
        <Field label="Localized names (JSON: {&quot;he&quot;: &quot;…&quot;})" id="cnm"><Textarea id="cnm" rows={3} value={names} onChange={(e) => setNames(e.target.value)} /></Field>
        <div className="flex gap-6 text-sm"><label className="flex items-center gap-2"><Switch checked={!!f.isActive} onCheckedChange={(v) => setF({ ...f, isActive: v })} />Active</label><label className="flex items-center gap-2"><Switch checked={!!f.isFeatured} onCheckedChange={(v) => setF({ ...f, isFeatured: v })} />Featured</label></div>
        <ErrorText e={save.error ?? remove.error} />
        <div className="flex justify-between"><Button onClick={() => save.mutate(undefined)} disabled={save.isPending}>Save</Button>{f.id && <Button variant="destructive" onClick={() => confirm('Delete channel and all its sources?') && remove.mutate(undefined)}>Delete</Button>}</div>
      </div>
    </Dialog>
  );
}

function SourceDialog({ src, onClose }: { src: Partial<Source>; onClose: () => void }) {
  const [f, setF] = useState(src);
  const playable = (PLAYABLE_RIGHTS as readonly string[]).includes(f.rightsStatus ?? '');
  const save = useAdminMutation(async () => {
    const body = { label: f.label, type: f.type, url: f.url, priority: Number(f.priority), rightsStatus: f.rightsStatus, drm: f.drm, allowedRegions: f.allowedRegions, blockedRegions: f.blockedRegions, requiresAuth: f.requiresAuth, isEnabled: f.isEnabled, monitor: f.monitor, notes: f.notes ?? null };
    await api(f.id ? `/v1/admin/sources/${f.id}` : '/v1/admin/sources', { method: f.id ? 'PATCH' : 'POST', json: f.id ? body : { ...body, channelId: f.channelId } });
    onClose();
  }, ['channels']);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={f.id ? 'Edit source' : 'Add source'}>
      <div className="space-y-3">
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">Only add sources you have verified as authorized by the rights holder. Enabling requires rights status <code>public_authorized</code> or <code>official_embed</code>; record evidence in notes.</p>
        <Field label="Label" id="sl"><Input id="sl" value={f.label ?? ''} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
        <Field label="URL (https; YouTube embeds: channel or video ID URL)" id="su"><Input id="su" value={f.url ?? ''} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" id="st"><Select id="st" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{SOURCE_TYPES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Rights status" id="sr"><Select id="sr" value={f.rightsStatus} onChange={(e) => setF({ ...f, rightsStatus: e.target.value })}>{RIGHTS_STATUSES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="DRM" id="sd"><Select id="sd" value={f.drm} onChange={(e) => setF({ ...f, drm: e.target.value })}>{['none', 'widevine', 'playready', 'fairplay', 'multi'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Priority (lower first)" id="sp"><Input id="sp" type="number" value={f.priority ?? 100} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })} /></Field>
          <Field label="Allowed regions (comma, empty=all)" id="sa"><Input id="sa" value={(f.allowedRegions ?? []).join(',')} onChange={(e) => setF({ ...f, allowedRegions: csv(e.target.value) })} /></Field>
          <Field label="Blocked regions" id="sb"><Input id="sb" value={(f.blockedRegions ?? []).join(',')} onChange={(e) => setF({ ...f, blockedRegions: csv(e.target.value) })} /></Field>
        </div>
        <Field label="Notes / evidence of authorization" id="sn"><Textarea id="sn" rows={3} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><Switch checked={!!f.isEnabled} disabled={!playable} onCheckedChange={(v) => setF({ ...f, isEnabled: v })} />Enabled</label>
          <label className="flex items-center gap-2"><Switch checked={!!f.monitor} onCheckedChange={(v) => setF({ ...f, monitor: v })} />Monitor</label>
          <label className="flex items-center gap-2"><Switch checked={!!f.requiresAuth} onCheckedChange={(v) => setF({ ...f, requiresAuth: v })} />Requires auth</label>
        </div>
        <ErrorText e={save.error} />
        <Button onClick={() => save.mutate(undefined)} disabled={save.isPending}>Save</Button>
      </div>
    </Dialog>
  );
}
