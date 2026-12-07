'use client';
import { useChannels } from '@/lib/queries';
import { useI18n, localName } from '@/i18n/provider';
import { statusKey } from '@/components/channel-card';
import { Badge } from '@/components/ui/primitives';

/** Public transparency page: what we stream and why. */
export default function SourcesPage() {
  const { t, locale } = useI18n();
  const { data = [] } = useChannels();
  return (
    <div className="container max-w-4xl space-y-6 py-10">
      <h1 className="text-2xl font-bold">{t('nav.sources')}</h1>
      <p className="text-muted-foreground">{t('footer.legal')}</p>
      <table className="w-full text-sm">
        <thead><tr className="border-b text-start"><th className="py-2 text-start">Channel</th><th className="text-start">Status</th><th className="text-start">{t('ch.officialSite')}</th></tr></thead>
        <tbody>{data.map((c) => (
          <tr key={c.id} className="border-b border-white/5"><td className="py-2">{localName(c.names, c.name, locale)}</td><td><Badge tone={c.availability.status === 'playable' ? 'ok' : 'muted'}>{t(statusKey(c.availability.status))}</Badge></td>
            <td>{c.officialWebsite ? <a className="text-primary-text underline" href={c.officialWebsite} target="_blank" rel="noopener noreferrer">{new URL(c.officialWebsite).hostname}</a> : '—'}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
