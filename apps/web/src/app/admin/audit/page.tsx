'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { PageTitle, Table, Td, fmt, useAdmin } from '@/components/admin/kit';

interface Log { id: string; actorId: string | null; action: string; targetType: string | null; targetId: string | null; meta: unknown; ip: string | null; createdAt: string }
export default function AdminAudit() {
  const [page, setPage] = useState(1); const [action, setAction] = useState('');
  const { data = [] } = useAdmin<Log[]>(['audit', page, action], `/v1/admin/audit?page=${page}${action ? `&action=${encodeURIComponent(action)}` : ''}`);
  return (
    <div>
      <PageTitle actions={<Input placeholder="Filter action (e.g. source.update)" value={action} onChange={(e) => { setPage(1); setAction(e.target.value); }} aria-label="Filter action" />}>Audit log</PageTitle>
      <Table head={['When', 'Actor', 'Action', 'Target', 'IP', 'Meta']}>
        {data.map((l) => <tr key={l.id}><Td className="text-xs">{fmt(l.createdAt)}</Td><Td className="text-xs">{l.actorId?.slice(0, 8) ?? 'system'}</Td><Td><code>{l.action}</code></Td><Td className="text-xs">{l.targetType} {l.targetId?.slice(0, 8)}</Td><Td className="text-xs">{l.ip}</Td><Td><code className="text-[10px]">{JSON.stringify(l.meta)?.slice(0, 120)}</code></Td></tr>)}
      </Table>
      <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={data.length < 100} onClick={() => setPage(page + 1)}>Next</Button></div>
    </div>
  );
}
