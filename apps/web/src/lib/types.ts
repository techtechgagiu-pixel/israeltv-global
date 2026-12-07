import type { Category, HealthStatus, PlanCode } from '@israeltv/shared';
import type { PlayableSource } from '@/player/policy';

export interface Programme { id: string; channelId: string; startsAt: string; endsAt: string; title: string; titles: Record<string, string>; description: string | null; category: string | null; imageUrl: string | null; rating: number | null; origin: string }
export interface ChannelCard {
  id: string; slug: string; name: string; names: Record<string, string>; description: Record<string, string>; category: Category; languages: string[];
  logoUrl: string | null; officialWebsite: string | null; isFeatured: boolean; minPlan: PlanCode; allowMultiview: boolean; parentalRating: number; sortOrder: number;
  availability: { status: string; reasons: string[]; health: HealthStatus; sourceCount?: number };
  epg: { now?: Programme; next?: Programme };
}
export interface ChannelDetail extends Omit<ChannelCard, 'availability'> { availability: { status: string; reasons: string[]; health: HealthStatus; sources: PlayableSource[] } }
export interface Profile { id: string; name: string; isKids: boolean; maxParentalRating: number; avatarColor: string }
export interface SessionUser { id: string; email: string; displayName: string; role: string; locale: string; timezone: string; showIsraelTime: boolean; mfaEnabled: boolean; emailVerified: boolean }
export interface Session { user: SessionUser | null; profiles: Profile[]; plan: PlanCode; limits?: { maxProfiles: number; maxDevices: number; maxMultiview: number }; csrfToken: string | null }
export interface HomeData { liveNow: ChannelCard[]; featured: ChannelCard[]; mostWatched: ChannelCard[]; rows: Record<string, ChannelCard[]> }
