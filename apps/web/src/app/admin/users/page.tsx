'use client';
import { useState } from 'react';
import { ROLES } from '@israeltv/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Input, Select, Badge } from '@/components/ui/primitives';
import { ErrorText, PageTitle, Table, Td, fmt, useAdmin, useAdminMutation, useCan } from '@/components/admin/kit';

interface U { id: string; email: string; displayName: string; role: string; createdAt: string; mfaEnabled: boolean; lockedUntil: string | null; emailVerifiedAt: string | null }
export default function AdminUsers() {
  const allowed = useCan(); const me = useSession().data?.user?.id;
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [term, setTerm] = useState('');
  const { data = [] } = useAdmin<U[]>(['users', term, page], `/v1/admin/users?page=${page}${term ? `&q=${encodeURIComponent(term)}` : ''}`);
  const role = useAdminMutation((v: { id: string; role: string }) => api(`/v1/admin/users/${v.id}/role`, { method: 'PATCH', json: { role: v.role } }), ['users']);
  const lock = useAdminMutation((v: { id: string; locked: boolean }) => api(`/v1/admin/users/${v.id}/lock`, { method: 'POST', json: { locked: v.locked } }), ['users']);
  return (
    <div>
      <PageTitle>Users & roles</PageTitle>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setTerm(q); }}><Input className="max-w-xs" placeholder="Search email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search email" /><Button type="submit" variant="secondary">Search</Button></form>
      <ErrorText e={role.error ?? lock.error} />
      <Table head={['Email', 'Name', 'Role', 'MFA', 'Verified', 'Created', '']}>
        {data.map((u) => { const locked = !!u.lockedUntil && new Date(u.lockedUntil) > new Date(); return (
          <tr key={u.id}><Td>{u.email}</Td><Td>{u.displayName}</Td>
            <Td>{allowed('roles:write') && u.id !== me ? <Select className="h-8" value={u.role} onChange={(e) => role.mutate({ id: u.id, role: e.target.value })} aria-label={`Role for ${u.email}`}>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select> : <Badge>{u.role}</Badge>}</Td>
            <Td>{u.mfaEnabled ? '✓' : '—'}</Td><Td>{u.emailVerifiedAt ? '✓' : '—'}</Td><Td className="text-xs">{fmt(u.createdAt)}</Td>
            <Td>{allowed('users:write') && u.id !== me && <Button size="sm" variant={locked ? 'outline' : 'ghost'} onClick={() => lock.mutate({ id: u.id, locked: !locked })}>{locked ? 'Unlock' : 'Lock'}</Button>}</Td></tr>); })}
      </Table>
      <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={data.length < 50} onClick={() => setPage(page + 1)}>Next</Button></div>
    </div>
  );
}
