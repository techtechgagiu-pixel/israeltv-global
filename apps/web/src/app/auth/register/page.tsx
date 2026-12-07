'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/primitives';
import { AuthShell } from '@/components/auth-shell';

export default function RegisterPage() {
  const { t, locale } = useI18n();
  const router = useRouter(); const qc = useQueryClient();
  const [f, setF] = useState({ displayName: '', email: '', password: '' });
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { await api('/v1/auth/register', { method: 'POST', json: { ...f, locale } }); await qc.invalidateQueries(); router.push('/'); }
    catch (x) { setErr(x instanceof Error ? x.message : t('common.error')); } finally { setBusy(false); }
  };
  return (
    <AuthShell title={t('auth.signup')}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('auth.name')} id="name"><Input id="name" required autoComplete="nickname" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
        <Field label={t('auth.email')} id="email"><Input id="email" type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={t('auth.password')} id="password" hint={t('auth.passwordHint')}><Input id="password" type="password" required minLength={10} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{t('auth.signup')}</Button>
      </form>
      <p className="mt-6 text-sm">{t('auth.haveAccount')} <Link href="/auth/login" className="text-primary-text underline underline-offset-4">{t('auth.signin')}</Link></p>
    </AuthShell>
  );
}
