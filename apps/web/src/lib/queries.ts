'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setCsrf } from './api';
import type { ChannelCard, ChannelDetail, HomeData, Programme, Session } from './types';
import { usePrefs } from '@/stores/prefs';

export const useSession = () => useQuery({
  queryKey: ['session'],
  queryFn: async () => { const s = await api<Session>('/v1/auth/session'); setCsrf(s.csrfToken); return s; },
  staleTime: 60_000,
});
export const useChannels = (initialData?: ChannelCard[] | null) => useQuery({ queryKey: ['channels'], queryFn: () => api<ChannelCard[]>('/v1/channels'), staleTime: 30_000, refetchInterval: 60_000, ...(initialData ? { initialData } : {}) });
export const useHome = () => useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/v1/home'), staleTime: 30_000, refetchInterval: 60_000 });
export const useChannel = (slug: string | null, initial?: ChannelDetail | null) => useQuery({ queryKey: ['channel', slug], queryFn: () => api<ChannelDetail>(`/v1/channels/${slug}`), enabled: !!slug, staleTime: 30_000, ...(initial && initial.slug === slug ? { initialData: initial } : {}) });
export const useEpg = (from: Date, to: Date, channel?: string) => useQuery({
  queryKey: ['epg', from.toISOString(), to.toISOString(), channel],
  queryFn: () => api<Programme[]>(`/v1/epg?from=${from.toISOString()}&to=${to.toISOString()}${channel ? `&channel=${channel}` : ''}`),
  staleTime: 60_000,
});

/** Favorites: server-synced when signed in, local otherwise. */
export function useFavorites() {
  const { data: session } = useSession();
  const local = usePrefs((s) => s.localFavorites);
  const toggleLocal = usePrefs((s) => s.toggleFavorite);
  const qc = useQueryClient();
  const remote = useQuery({ queryKey: ['favorites'], queryFn: () => api<string[]>('/v1/me/favorites'), enabled: !!session?.user });
  const mut = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => api(`/v1/me/favorites/${id}`, { method: on ? 'PUT' : 'DELETE' }),
    onMutate: async ({ id, on }) => { qc.setQueryData<string[]>(['favorites'], (old = []) => (on ? [id, ...old] : old.filter((x) => x !== id))); },
    onSettled: () => qc.invalidateQueries({ queryKey: ['favorites'] }),
  });
  const ids = session?.user ? remote.data ?? [] : local;
  return { ids, isFavorite: (id: string) => ids.includes(id), toggle: (id: string) => (session?.user ? mut.mutate({ id, on: !ids.includes(id) }) : toggleLocal(id)) };
}

export function sendTelemetry(channelId: string, e: Record<string, unknown>) {
  void api('/v1/playback/events', { method: 'POST', json: { channelId, ...e }, keepalive: true }).catch(() => undefined);
}
