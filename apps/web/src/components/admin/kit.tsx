'use client';
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { can, type Permission, type Role } from '@israeltv/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/queries';
import { Badge } from '@/components/ui/primitives';

/** Admin UI is staff-facing and English-only; the API enforces permissions, this only hides controls. */
export function useCan() {
  const { data } = useSession();
  const role = (data?.user?.role ?? 'user') as Role;
  return (p: Permission) => can(role, p);
}
export const useAdmin = <T,>(key: QueryKey, path: string, enabled = true) => useQuery({ queryKey: ['admin', ...key], queryFn: () => api<T>(path), enabled });
export function useAdminMutation<V>(fn: (v: V) => Promise<unknown>, invalidate: QueryKey = []) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({ mutationFn: fn, onSuccess: () => { setError(null); void qc.invalidateQueries({ queryKey: ['admin', ...invalidate] }); }, onError: (e: Error) => setError(e.message) });
  return { ...m, error };
}
export const HEALTH_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'muted'> = { online: 'ok', degraded: 'warn', offline: 'bad', auth_required: 'warn', region_restricted: 'warn', license_required: 'muted', unknown: 'muted' };
export const HealthBadge = ({ s }: { s: string }) => <Badge tone={HEALTH_TONE[s] ?? 'muted'}>{s.replace('_', ' ')}</Badge>;
export const PageTitle = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold">{children}</h1><div className="flex gap-2">{actions}</div></div>;
export const ErrorText = ({ e }: { e: string | null }) => e ? <p role="alert" className="text-sm text-destructive">{e}</p> : null;
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr>{head.map((h) => <th key={h} className="px-3 py-2 text-start font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-border">{children}</tbody></table></div>;
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={`px-3 py-2 align-top ${className ?? ''}`}>{children}</td>;
export const fmt = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('en-GB') : '—');
export const csv = (s: string) => s.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
