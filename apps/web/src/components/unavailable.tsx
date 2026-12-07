'use client';
import Link from 'next/link';
import { ExternalLink, Lock, Globe2 } from 'lucide-react';
import { Button } from './ui/button';
import { useI18n } from '@/i18n/provider';
import type { MessageKey } from '@/i18n/messages';

export function Unavailable({ status, officialWebsite, name }: { status: string; officialWebsite: string | null; name: string }) {
  const { t } = useI18n();
  const longKey = `status.${status}.long` as MessageKey;
  const msg = t(longKey) === longKey ? t('status.license_required.long') : t(longKey);
  return (
    <div className="grid aspect-video w-full place-items-center bg-gradient-to-br from-card to-background p-6 text-center" data-testid="unavailable" data-status={status}>
      <div className="max-w-lg space-y-4">
        {status === 'plan_required' ? <Lock className="mx-auto h-10 w-10 text-primary-text" /> : <Globe2 className="mx-auto h-10 w-10 text-muted-foreground" />}
        <h2 className="text-xl font-semibold">{name}</h2>
        <p className="text-muted-foreground">{msg}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {status === 'plan_required' && <Button asChild><Link href="/plans">{t('nav.plans')}</Link></Button>}
          {officialWebsite && <Button variant="outline" asChild><a href={officialWebsite} target="_blank" rel="noopener noreferrer">{t('ch.officialSite')} <ExternalLink className="h-4 w-4" /></a></Button>}
        </div>
      </div>
    </div>
  );
}
