'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { startAuthentication } from '@simplewebauthn/browser';
import { KeyRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useI18n } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/primitives';
import { AuthShell, useProviders } from '@/components/auth-shell';


export default function LoginPage() {
  const { t } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: prov } = useProviders();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [totp, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const done = async () => { await qc.invalidateQueries(); router.push('/'); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { await api('/v1/auth/login', { method: 'POST', json: { email, password, ...(totp ? { totp } : {}) } }); await done(); }
    catch (x) { if (x instanceof ApiError && x.code === 'mfa_required') setNeedTotp(true); else setErr(x instanceof Error ? x.message : t('common.error')); }
    finally { setBusy(false); }
  };
  const passkey = async () => {
    setErr(null);
    try {
      const opts = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/v1/auth/passkeys/login/options', { method: 'POST', json: {} });
      const response = await startAuthentication({ optionsJSON: opts });
      await api('/v1/auth/passkeys/login/verify', { method: 'POST', json: { response } }); await done();
    } catch (x) { setErr(x instanceof Error ? x.message : t('common.error')); }
  };
  return (
    <AuthShell title={t('auth.signin')}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('auth.email')} id="email"><Input id="email" type="email" autoComplete="username webauthn" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t('auth.password')} id="password"><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {needTotp && <Field label={t('auth.totp')} id="totp"><Input id="totp" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} autoFocus value={totp} onChange={(e) => setTotp(e.target.value)} /></Field>}
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{t('auth.signin')}</Button>
      </form>
      <div className="my-4 text-center text-xs text-muted-foreground">{t('auth.or')}</div>
      <div className="space-y-2">
        {prov?.passkeys && <Button variant="outline" className="w-full" onClick={() => void passkey()}><KeyRound className="h-4 w-4" />{t('auth.passkey')}</Button>}
        {prov?.google && <Button variant="outline" className="w-full" asChild><a href="/api/v1/auth/oauth/google/start">{t('auth.google')}</a></Button>}
        {prov?.apple && <Button variant="outline" className="w-full" asChild><a href="/api/v1/auth/oauth/apple/start">{t('auth.apple')}</a></Button>}
      </div>
      <div className="mt-6 flex justify-between text-sm">
        <Link href="/auth/reset" className="text-primary-text underline underline-offset-4">{t('auth.forgot')}</Link>
        <span>{t('auth.noAccount')} <Link href="/auth/register" className="text-primary-text underline underline-offset-4">{t('auth.signup')}</Link></span>
      </div>
    </AuthShell>
  );
}
