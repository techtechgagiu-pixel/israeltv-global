'use client';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useSession } from '@/lib/queries';
import { useI18n } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Card, Badge } from '@/components/ui/primitives';
import { useState } from 'react';

interface Billing { subscription: null | { planCode: string; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; currency: string; interval: string }; invoices: Array<{ id: string; amountMinor: number; currency: string; status: string; hostedUrl: string | null; createdAt: string }> }
export default function BillingPage() {
  const { t, locale } = useI18n(); const qc = useQueryClient();
  const { data: s } = useSession();
  const { data } = useQuery({ queryKey: ['billing'], queryFn: () => api<Billing>('/v1/billing/subscription'), enabled: !!s?.user });
  const [err, setErr] = useState<string | null>(null);
  const go = async (path: string) => { setErr(null); try { const r = await api<{ url?: string }>(path, { method: 'POST', json: {} }); if (r.url) window.location.href = r.url; else await qc.invalidateQueries(); } catch (e) { setErr((e as Error).message); } };
  if (!s?.user) return <div className="container py-10"><Link href="/auth/login" className="text-primary-text underline">{t('nav.signin')}</Link></div>;
  const sub = data?.subscription;
  return (
    <div className="container max-w-3xl space-y-6 py-10">
      <h1 className="text-2xl font-bold">{t('acc.billing')}</h1>
      <Card className="space-y-3 p-6">
        <p className="text-lg">{t('plans.current')}: <strong>{t(`plan.${s.plan}` as never)}</strong> {sub && <Badge tone={sub.status === 'active' || sub.status === 'trialing' ? 'ok' : 'warn'}>{sub.status}</Badge>}</p>
        {sub?.currentPeriodEnd && <p className="text-sm text-muted-foreground">{sub.cancelAtPeriodEnd ? '⏹ ' : '↻ '}{new Date(sub.currentPeriodEnd).toLocaleDateString(locale)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link href="/plans">{t('nav.plans')}</Link></Button>
          {sub && <Button variant="outline" onClick={() => void go('/v1/billing/portal')}>{t('plans.manage')}</Button>}
          {sub && !sub.cancelAtPeriodEnd && sub.status !== 'canceled' && <Button variant="destructive" onClick={() => void go('/v1/billing/cancel')}>{t('plans.cancel')}</Button>}
        </div>
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      </Card>
      <Card className="p-6">
        <h2 className="mb-3 font-semibold">{t('plans.invoices')}</h2>
        {data?.invoices.length ? <ul className="divide-y text-sm">{data.invoices.map((i) => <li key={i.id} className="flex justify-between py-2"><span>{new Date(i.createdAt).toLocaleDateString(locale)} · {i.status}</span><span>{new Intl.NumberFormat(locale, { style: 'currency', currency: i.currency.toUpperCase() }).format(i.amountMinor / 100)} {i.hostedUrl && <a className="ms-2 text-primary-text underline" href={i.hostedUrl} target="_blank" rel="noopener noreferrer">PDF</a>}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">—</p>}
      </Card>
    </div>
  );
}
