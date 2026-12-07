'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card } from './ui/primitives';
export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="container grid min-h-[70vh] place-items-center py-10"><Card className="w-full max-w-md p-8"><h1 className="mb-6 text-2xl font-bold">{title}</h1>{children}</Card></div>;
}
export function useProviders() { return useQuery({ queryKey: ['providers'], queryFn: () => api<{ google: boolean; apple: boolean; passkeys: boolean }>('/v1/auth/providers') }); }
