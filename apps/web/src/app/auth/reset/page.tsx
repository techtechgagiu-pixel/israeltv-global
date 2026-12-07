'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/primitives';
import { AuthShell } from '@/components/auth-shell';

function Reset() {
  const { t } = useI18n();
  const token = useSearchParams().get('token');
  const [v, setV] = useState(''); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      if (token) { await api('/v1/auth/password/reset-confirm', { method: 'POST', json: { token, password: v } }); setMsg(t('auth.resetDone')); }
      else { await api('/v1/auth/password/reset-request', { method: 'POST', json: { email: v } }); setMsg(t('auth.resetSent')); }
    } catch (x) { setErr(x instanceof Error ? x.message : t('common.error')); }
  };
  return (
    <AuthShell title={t('auth.resetTitle')}>
      {msg ? <p role="status">{msg} {token && <Link href="/auth/login" className="text-primary-text underline">{t('auth.signin')}</Link>}</p> : (
        <form onSubmit={submit} className="space-y-4">
          {token ? <Field label={t('auth.newPassword')} id="p" hint={t('auth.passwordHint')}><Input id="p" type="password" minLength={10} required autoComplete="new-password" value={v} onChange={(e) => setV(e.target.value)} /></Field>
            : <Field label={t('auth.email')} id="e"><Input id="e" type="email" required value={v} onChange={(e) => setV(e.target.value)} /></Field>}
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <Button type="submit" className="w-full">{token ? t('common.save') : t('auth.resetSend')}</Button>
        </form>
      )}
    </AuthShell>
  );
}
export default function Page() { return <Suspense><Reset /></Suspense>; }
