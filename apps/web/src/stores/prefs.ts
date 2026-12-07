'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_LOCALE, type Locale } from '@israeltv/shared';

interface Prefs {
  locale: Locale; volume: number; muted: boolean; lastChannel: string | null; tvMode: boolean; showIsraelTime: boolean;
  timezone: string; profileId: string | null; localFavorites: string[]; recent: string[]; showStats: boolean;
  set: (p: Partial<Omit<Prefs, 'set' | 'toggleFavorite' | 'pushRecent'>>) => void;
  toggleFavorite: (id: string) => void;
  pushRecent: (slug: string) => void;
}
const guessTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Bucharest'; } catch { return 'Europe/Bucharest'; } };

export const usePrefs = create<Prefs>()(persist((set) => ({
  locale: DEFAULT_LOCALE, volume: 0.8, muted: false, lastChannel: null, tvMode: false, showIsraelTime: true,
  timezone: typeof window === 'undefined' ? 'Europe/Bucharest' : guessTz(), profileId: null, localFavorites: [], recent: [], showStats: false,
  set: (p) => set(p),
  toggleFavorite: (id) => set((s) => ({ localFavorites: s.localFavorites.includes(id) ? s.localFavorites.filter((x) => x !== id) : [id, ...s.localFavorites].slice(0, 200) })),
  pushRecent: (slug) => set((s) => ({ recent: [slug, ...s.recent.filter((x) => x !== slug)].slice(0, 20), lastChannel: slug })),
}), { name: 'itv-prefs', version: 1 }));
