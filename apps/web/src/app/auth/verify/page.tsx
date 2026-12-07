'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n/provider';
import { AuthShell } from '@/components/auth-shell';

function Verify() {
  const { t } = useI18n();
  const token = useSearchParams().get('token');
  const [state, setState] = useState<'pending' | 'ok' | 'error'>('pending');
  useEffect(() => { if (token) api('/v1/auth/verify-email', { method: 'POST', json: { token } }).then(() => setState('ok')).catch(() => setState('error')); else setState('error'); }, [token]);
  return <AuthShell title="Email"><p role="status">{state === 'pending' ? t('common.loading') : state === 'ok' ? '✓' : t('common.error')}</p></AuthShell>;
}
export default function Page() { return <Suspense><Verify /></Suspense>; }
