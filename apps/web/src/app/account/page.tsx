'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Tabs from '@radix-ui/react-tabs';
import QRCode from 'qrcode';
import { startRegistration } from '@simplewebauthn/browser';
import { TIMEZONES } from '@israeltv/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/queries';
import { useI18n } from '@/i18n/provider';
import { usePrefs } from '@/stores/prefs';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, Select, Badge } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/switch';
import type { Profile } from '@/lib/types';

export default function AccountPage() {
  const { t } = useI18n();
  const router = useRouter();
  const { data: s, isLoading } = useSession();
  useEffect(() => { if (!isLoading && !s?.user) router.replace('/auth/login'); }, [isLoading, s, router]);
  if (!s?.user) return null;
  const tabs = [['prefs', t('acc.profile')], ['profiles', t('acc.profiles')], ['devices', t('acc.devices')], ['security', t('acc.security')], ['privacy', t('acc.privacy')]] as const;
  return (
    <div className="container max-w-4xl space-y-6 py-8">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">{t('acc.title')}</h1><Button variant="outline" asChild><Link href="/account/billing">{t('acc.billing')} · {t(`plan.${s.plan}` as never)}</Link></Button></div>
      <Tabs.Root defaultValue="prefs">
        <Tabs.List className="mb-4 flex flex-wrap gap-1 border-b" aria-label={t('acc.title')}>
          {tabs.map(([v, l]) => <Tabs.Trigger key={v} value={v} className="border-b-2 border-transparent px-4 py-2 text-sm data-[state=active]:border-primary data-[state=active]:text-primary-text">{l}</Tabs.Trigger>)}
        </Tabs.List>
        <Tabs.Content value="prefs"><Prefs /></Tabs.Content>
        <Tabs.Content value="profiles"><Profiles /></Tabs.Content>
        <Tabs.Content value="devices"><Devices /></Tabs.Content>
        <Tabs.Content value="security"><Security /></Tabs.Content>
        <Tabs.Content value="privacy"><Privacy /></Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function Prefs() {
  const { t } = useI18n();
  const { data: s } = useSession(); const qc = useQueryClient();
  const prefs = usePrefs();
  const [f, setF] = useState({ displayName: s!.user!.displayName, timezone: s!.user!.timezone, showIsraelTime: s!.user!.showIsraelTime });
  const [ok, setOk] = useState(false);
  const save = useMutation({ mutationFn: () => api('/v1/me', { method: 'PATCH', json: f }), onSuccess: () => { prefs.set({ timezone: f.timezone, showIsraelTime: f.showIsraelTime }); setOk(true); void qc.invalidateQueries({ queryKey: ['session'] }); } });
  const zones = Array.from(new Set([...TIMEZONES, f.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone]));
  return (
    <Card className="space-y-4 p-6">
      <Field label={t('auth.name')} id="dn"><Input id="dn" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
      <Field label={t('acc.timezone')} id="tz"><Select id="tz" value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>{zones.map((z) => <option key={z}>{z}</option>)}</Select></Field>
      <label className="flex items-center gap-3 text-sm"><Switch checked={f.showIsraelTime} onCheckedChange={(v) => setF({ ...f, showIsraelTime: v })} />{t('acc.showIsrael')}</label>
      <div className="flex items-center gap-3"><Button onClick={() => save.mutate()} disabled={save.isPending}>{t('acc.save')}</Button>{ok && <span role="status" className="text-sm text-emerald-400">{t('acc.saved')}</span>}</div>
    </Card>
  );
}

function Profiles() {
  const { t } = useI18n();
  const { data: s } = useSession(); const qc = useQueryClient();
  const [f, setF] = useState({ name: '', isKids: false, maxParentalRating: 18 });
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['session'] });
  const add = useMutation({ mutationFn: () => api('/v1/me/profiles', { method: 'POST', json: f }), onSuccess: () => { setF({ name: '', isKids: false, maxParentalRating: 18 }); setErr(null); void refresh(); }, onError: (e: Error) => setErr(e.message) });
  const del = useMutation({ mutationFn: (id: string) => api(`/v1/me/profiles/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e: Error) => setErr(e.message) });
  const upd = useMutation({ mutationFn: (p: Profile) => api(`/v1/me/profiles/${p.id}`, { method: 'PATCH', json: { maxParentalRating: p.maxParentalRating } }), onSuccess: refresh });
  return (
    <div className="space-y-4">
      <ul className="grid gap-3 sm:grid-cols-2">
        {s!.profiles.map((p) => (
          <li key={p.id}><Card className="flex items-center gap-3 p-4">
            <span className="grid h-10 w-10 place-items-center rounded-full font-bold" style={{ background: p.avatarColor }}>{p.name[0]}</span>
            <div className="flex-1"><p className="font-medium">{p.name} {p.isKids && <Badge>{t('acc.kids')}</Badge>}</p>
              <label className="text-xs text-muted-foreground">{t('acc.maxRating')}: <Select className="h-7 text-xs" value={p.maxParentalRating} onChange={(e) => upd.mutate({ ...p, maxParentalRating: Number(e.target.value) })}>{[0, 8, 12, 16, 18].map((r) => <option key={r} value={r}>{r}+</option>)}</Select></label>
            </div>
            <Button variant="ghost" size="sm" onClick={() => del.mutate(p.id)}>{t('common.delete')}</Button>
          </Card></li>
        ))}
      </ul>
      <Card className="space-y-3 p-4">
        <p className="text-sm text-muted-foreground">{s!.profiles.length}/{s!.limits?.maxProfiles ?? 1}</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('auth.name')} id="pn"><Input id="pn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <label className="flex items-center gap-2 pb-2 text-sm"><Switch checked={f.isKids} onCheckedChange={(v) => setF({ ...f, isKids: v, maxParentalRating: v ? 8 : 18 })} />{t('acc.kids')}</label>
          <Button onClick={() => add.mutate()} disabled={!f.name}>{t('acc.addProfile')}</Button>
        </div>
        {err && <p role="alert" className="text-sm text-destructive">{err} {err.includes('plan') && <Link className="text-primary-text underline" href="/plans">{t('nav.plans')}</Link>}</p>}
      </Card>
    </div>
  );
}

function Devices() {
  const { t } = useI18n(); const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['sessions'], queryFn: () => api<Array<{ id: string; deviceName: string; ip: string; lastSeenAt: string; current: boolean }>>('/v1/me/sessions') });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/v1/me/sessions/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }) });
  const others = useMutation({ mutationFn: () => api('/v1/me/sessions/revoke-others', { method: 'POST', json: {} }), onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }) });
  return (
    <Card className="divide-y">
      {data.map((d) => (
        <div key={d.id} className="flex items-center gap-3 p-4">
          <div className="flex-1"><p className="font-medium">{d.deviceName} {d.current && <Badge tone="ok">{t('acc.current')}</Badge>}</p><p className="text-xs text-muted-foreground">{d.ip} · {new Date(d.lastSeenAt).toLocaleString()}</p></div>
          {!d.current && <Button variant="outline" size="sm" onClick={() => revoke.mutate(d.id)}>{t('acc.revoke')}</Button>}
        </div>
      ))}
      <div className="p-4"><Button variant="secondary" onClick={() => others.mutate()}>{t('acc.revokeOthers')}</Button></div>
    </Card>
  );
}

function Security() {
  const { t } = useI18n(); const qc = useQueryClient();
  const { data: s } = useSession();
  const [qr, setQr] = useState<string | null>(null); const [secret, setSecret] = useState(''); const [code, setCode] = useState(''); const [msg, setMsg] = useState<string | null>(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const pks = useQuery({ queryKey: ['passkeys'], queryFn: () => api<Array<{ id: string; name: string; createdAt: string }>>('/v1/auth/passkeys') });
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); setMsg(ok); await qc.invalidateQueries(); } catch (e) { setMsg((e as Error).message); } };
  const setup = () => run(async () => { const r = await api<{ secret: string; otpauthUrl: string }>('/v1/auth/mfa/setup', { method: 'POST', json: {} }); setSecret(r.secret); setQr(await QRCode.toDataURL(r.otpauthUrl)); }, '');
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t('acc.mfa')} {s?.user?.mfaEnabled && <Badge tone="ok">ON</Badge>}</h2>
        {!s?.user?.mfaEnabled && !qr && <Button onClick={() => void setup()}>{t('acc.mfaEnable')}</Button>}
        {qr && !s?.user?.mfaEnabled && (<div className="space-y-3"><p className="text-sm">{t('acc.mfaScan')}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="TOTP QR code" className="h-44 w-44 rounded bg-white p-2" /><code className="block text-xs">{secret}</code>
          <div className="flex gap-2"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} aria-label={t('auth.totp')} className="w-32" /><Button onClick={() => void run(() => api('/v1/auth/mfa/enable', { method: 'POST', json: { code } }), '✓')}>{t('common.save')}</Button></div></div>)}
        {s?.user?.mfaEnabled && <div className="flex gap-2"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} aria-label={t('auth.totp')} className="w-32" /><Button variant="destructive" onClick={() => void run(() => api('/v1/auth/mfa/disable', { method: 'POST', json: { code } }), '✓')}>{t('acc.mfaDisable')}</Button></div>}
      </Card>
      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t('acc.passkeys')}</h2>
        <ul className="text-sm">{(pks.data ?? []).map((p) => <li key={p.id} className="flex items-center justify-between py-1">{p.name} · {new Date(p.createdAt).toLocaleDateString()}<Button size="sm" variant="ghost" onClick={() => void run(() => api(`/v1/auth/passkeys/${encodeURIComponent(p.id)}`, { method: 'DELETE' }), '✓')}>{t('common.delete')}</Button></li>)}</ul>
        <Button variant="outline" onClick={() => void run(async () => {
          const opts = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>('/v1/auth/passkeys/register/options', { method: 'POST', json: {} });
          const response = await startRegistration({ optionsJSON: opts });
          await api('/v1/auth/passkeys/register/verify', { method: 'POST', json: { response, name: navigator.platform || 'Passkey' } });
        }, '✓')}>{t('acc.addPasskey')}</Button>
      </Card>
      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t('acc.changePassword')}</h2>
        <Field label={t('acc.currentPassword')} id="cp"><Input id="cp" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
        <Field label={t('auth.newPassword')} id="np" hint={t('auth.passwordHint')}><Input id="np" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
        <Button onClick={() => void run(() => api('/v1/auth/password/change', { method: 'POST', json: pw }), t('acc.saved'))}>{t('common.save')}</Button>
      </Card>
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </div>
  );
}

function Privacy() {
  const { t } = useI18n(); const router = useRouter(); const qc = useQueryClient();
  const [confirm, setConfirm] = useState(''); const [password, setPassword] = useState(''); const [err, setErr] = useState<string | null>(null);
  const exportData = async () => {
    const data = await api('/v1/me/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'israeltv-data-export.json'; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap gap-3 p-6">
        <Button variant="outline" onClick={() => void exportData()}>{t('acc.export')}</Button>
        <Button variant="outline" onClick={() => void api('/v1/me/history', { method: 'DELETE' }).then(() => qc.invalidateQueries())}>{t('acc.history')}</Button>
      </Card>
      <Card className="space-y-3 border-destructive/40 p-6">
        <h2 className="font-semibold text-destructive">{t('acc.delete')}</h2>
        <p className="text-sm text-muted-foreground">{t('acc.deleteConfirm')}</p>
        <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="DELETE" placeholder="DELETE" />
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label={t('auth.password')} placeholder={t('auth.password')} />
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <Button variant="destructive" disabled={confirm !== 'DELETE'} onClick={() => void api('/v1/me/delete', { method: 'POST', json: { confirm, password } }).then(async () => { await qc.invalidateQueries(); router.push('/'); }).catch((e: Error) => setErr(e.message))}>{t('acc.delete.btn')}</Button>
      </Card>
    </div>
  );
}
