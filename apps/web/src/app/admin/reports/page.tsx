'use client';
import { Card } from '@/components/ui/primitives';
import { PageTitle } from '@/components/admin/kit';

const KINDS: Array<[string, string]> = [['users', 'Users (no password data)'], ['subscriptions', 'Subscriptions'], ['channels', 'Channels & rights'], ['health', 'Source health checks'], ['playback', 'Playback events (30 days)']];
export default function AdminReports() {
  return (
    <div>
      <PageTitle>CSV reports</PageTitle>
      <p className="mb-4 text-sm text-muted-foreground">Exports are audited. Cells beginning with = + - @ are escaped to prevent spreadsheet formula injection.</p>
      <div className="grid gap-3 sm:grid-cols-2">{KINDS.map(([k, l]) => <Card key={k} className="flex items-center justify-between p-4"><span>{l}</span><a className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground" href={`/api/v1/admin/reports/${k}`} download>Download CSV</a></Card>)}</div>
    </div>
  );
}
