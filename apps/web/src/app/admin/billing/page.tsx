'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, Textarea, Badge } from '@/components/ui/primitives';
import { ErrorText, PageTitle, Table, Td, fmt, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface Plan { code: string; name: string; features: string[]; maxProfiles: number; maxDevices: number; maxMultiview: number; trialDays: number; isActive: boolean; prices: Array<{ currency: string; interval: string; amountMinor: number; stripePriceId: string | null }> }
interface Sub { id: string; userId: string; planCode: string; status: string; currency: string; interval: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; createdAt: string }
export default function AdminBilling() {
  const w = useCan()('subscriptions:write');
  const { data: plans = [] } = useAdmin<Plan[]>(['plans'], '/v1/admin/plans');
  const { data: subs = [] } = useAdmin<Sub[]>(['subs'], '/v1/admin/subscriptions');
  return (
    <div className="space-y-6">
      <PageTitle>Plans & subscriptions</PageTitle>
      <p className="text-sm text-muted-foreground">Prices are charged via Stripe Checkout using inline price data (test mode unless live billing is explicitly enabled by the owner).</p>
      <div className="grid gap-3 lg:grid-cols-3">{plans.map((p) => <PlanCard key={p.code} p={p} editable={w} />)}</div>
      <h2 className="font-semibold">Subscriptions</h2>
      <Table head={['User', 'Plan', 'Status', 'Currency', 'Period end', 'Created']}>
        {subs.map((s) => <tr key={s.id}><Td className="text-xs">{s.userId.slice(0, 8)}</Td><Td>{s.planCode}</Td><Td><Badge tone={s.status === 'active' || s.status === 'trialing' ? 'ok' : 'warn'}>{s.status}{s.cancelAtPeriodEnd ? ' (cancelling)' : ''}</Badge></Td><Td>{s.currency.toUpperCase()}/{s.interval}</Td><Td className="text-xs">{fmt(s.currentPeriodEnd)}</Td><Td className="text-xs">{fmt(s.createdAt)}</Td></tr>)}
      </Table>
    </div>
  );
}
function PlanCard({ p, editable }: { p: Plan; editable: boolean }) {
  const [json, setJson] = useState(JSON.stringify({ name: p.name, maxProfiles: p.maxProfiles, maxDevices: p.maxDevices, maxMultiview: p.maxMultiview, trialDays: p.trialDays, isActive: p.isActive, features: p.features, prices: p.prices }, null, 1));
  const save = useAdminMutation(() => api(`/v1/admin/plans/${p.code}`, { method: 'PUT', json: { code: p.code, ...(JSON.parse(json) as object) } }), ['plans']);
  return (
    <Card className="space-y-2 p-4">
      <h3 className="font-semibold">{p.name} <Badge>{p.code}</Badge></h3>
      <ul className="text-xs text-muted-foreground">{p.prices.map((x) => <li key={x.currency + x.interval}>{(x.amountMinor / 100).toFixed(2)} {x.currency}/{x.interval}</li>)}</ul>
      {editable && <><Textarea rows={10} className="font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} aria-label={`${p.code} plan JSON`} /><ErrorText e={save.error} /><Button size="sm" onClick={() => { try { JSON.parse(json); save.mutate(undefined); } catch { alert('Invalid JSON'); } }}>Save plan</Button></>}
    </Card>
  );
}
