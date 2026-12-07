'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n/provider';
import { Button } from '@/components/ui/button';
import { Card, Textarea } from '@/components/ui/primitives';

export default function SupportPage() {
  const { t, locale } = useI18n();
  const [msg, setMsg] = useState('');
  const [log, setLog] = useState<Array<{ q: string; a: string }>>([]);
  const [busy, setBusy] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); if (!msg.trim()) return; setBusy(true);
    try { const r = await api<{ answer: string }>('/v1/ai/assistant', { method: 'POST', json: { message: msg, locale } }); setLog((l) => [...l, { q: msg, a: r.answer }]); setMsg(''); }
    catch (x) { setLog((l) => [...l, { q: msg, a: (x as Error).message }]); } finally { setBusy(false); }
  };
  return (
    <div className="container max-w-2xl space-y-4 py-10">
      <h1 className="text-2xl font-bold">{t('support.title')}</h1>
      <p className="text-xs text-muted-foreground">{t('support.faqNote')}</p>
      <div className="space-y-3" aria-live="polite">{log.map((m, i) => <Card key={i} className="space-y-2 p-4"><p className="font-medium">{m.q}</p><p className="text-sm text-muted-foreground">{m.a}</p></Card>)}</div>
      <form onSubmit={send} className="space-y-2"><Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t('support.ask')} aria-label={t('support.ask')} maxLength={1000} /><Button type="submit" disabled={busy}>{t('support.send')}</Button></form>
    </div>
  );
}
