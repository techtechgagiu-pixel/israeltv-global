'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import type { Currency } from '@israeltv/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/queries';
import { useI18n } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Card, Input, Select, Badge } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

interface Plan { code: 'free' | 'premium' | 'family'; name: string; features: string[]; maxProfiles: number; maxDevices: number; maxMultiview: number; trialDays: number; prices: Array<{ currency: Currency; interval: 'month' | 'year'; amountMinor: number }> }
export default function PlansPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { data: s } = useSession();
  const { data: plans = [] } = useQuery({ queryKey: ['plans'], queryFn: () => api<Plan[]>('/v1/plans') });
  const { data: billing } = useQuery({ queryKey: ['billing-config'], queryFn: () => api<{ enabled: boolean; mode: string }>('/v1/billing/config') });
  const [currency, setCurrency] = useState<Currency>(locale === 'he' ? 'ILS' : locale === 'ro' ? 'RON' : 'EUR');
  const [interval, setInterval] = useState<'month' | 'year'>('month');
  const [coupon, setCoupon] = useState(''); const [err, setErr] = useState<string | null>(null);
  const order = ['free', 'premium', 'family'];
  const checkout = async (plan: string) => {
    if (!s?.user) { router.push('/auth/login'); return; }
    setErr(null);
    try { const r = await api<{ url: string }>('/v1/billing/checkout', { method: 'POST', json: { plan, currency, interval, ...(coupon ? { coupon } : {}) } }); window.location.href = r.url; }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="container max-w-5xl space-y-6 py-10">
      <div className="text-center"><h1 className="text-3xl font-bold">{t('plans.title')}</h1><p className="mt-2 text-sm text-muted-foreground">{t('plans.legalNote')}</p></div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="flex rounded-lg border p-1" role="radiogroup">{(['month', 'year'] as const).map((i) => <button key={i} role="radio" aria-checked={interval === i} onClick={() => setInterval(i)} className={cn('rounded-md px-4 py-1.5 text-sm', interval === i && 'bg-primary')}>{t(i === 'month' ? 'plans.month' : 'plans.year')}</button>)}</div>
        <Select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} aria-label="Currency">{['EUR', 'RON', 'ILS'].map((c) => <option key={c}>{c}</option>)}</Select>
        <Input className="w-40" placeholder={t('plans.coupon')} value={coupon} onChange={(e) => setCoupon(e.target.value)} aria-label={t('plans.coupon')} />
      </div>
      {billing && !billing.enabled && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-center text-sm" role="status">{t('plans.billingOff')}</p>}
      {billing?.mode === 'test' && <p className="text-center text-xs text-muted-foreground">Stripe TEST MODE</p>}
      <div className="grid gap-4 md:grid-cols-3">
        {[...plans].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)).map((p) => {
          const price = p.prices.find((x) => x.currency === currency && x.interval === interval);
          const current = s?.plan === p.code;
          return (
            <Card key={p.code} className={cn('flex flex-col p-6', p.code === 'premium' && 'border-primary shadow-lg shadow-primary/20')} data-testid={`plan-${p.code}`}>
              <h2 className="text-xl font-semibold">{t(`plan.${p.code}` as never)}</h2>
              <p className="my-4 text-3xl font-bold">{price ? new Intl.NumberFormat(locale, { style: 'currency', currency }).format(price.amountMinor / 100) : new Intl.NumberFormat(locale, { style: 'currency', currency }).format(0)}<span className="text-sm font-normal text-muted-foreground">/{t(interval === 'month' ? 'plans.month' : 'plans.year')}</span></p>
              {p.trialDays > 0 && <Badge className="mb-3 self-start">{t('plans.trial', { n: p.trialDays })}</Badge>}
              <ul className="mb-6 flex-1 space-y-2 text-sm">
                {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-primary-text" />{t(`feat.${f}` as never)}</li>)}
                <li className="text-muted-foreground">👤 {p.maxProfiles} · 📱 {p.maxDevices} · ▦ {p.maxMultiview}</li>
              </ul>
              {current ? <Badge tone="ok" className="self-start">{t('plans.current')}</Badge>
                : p.code !== 'free' && <Button onClick={() => void checkout(p.code)} disabled={!billing?.enabled || !price}>{t('plans.choose')}</Button>}
            </Card>
          );
        })}
      </div>
      {err && <p role="alert" className="text-center text-sm text-destructive">{err}</p>}
    </div>
  );
}
