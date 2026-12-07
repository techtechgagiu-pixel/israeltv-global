export const LOCALES = ['he', 'en', 'ro', 'ru', 'fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const RTL_LOCALES: readonly Locale[] = ['he', 'ar'];
export const DEFAULT_LOCALE: Locale = 'he';
export const isRtl = (l: Locale): boolean => RTL_LOCALES.includes(l);

export const CATEGORIES = [
  'news', 'general', 'sports', 'entertainment', 'movies', 'kids', 'music',
  'radio', 'parliament', 'education', 'international', 'demo',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** How a source is delivered to the viewer's browser. */
export const SOURCE_TYPES = ['hls', 'dash', 'mp4', 'audio', 'youtube', 'iframe', 'external_link'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** Legal classification required by product brief §3. */
export const RIGHTS_STATUSES = [
  'public_authorized',     // public & authorized (e.g. demo streams, open licence)
  'official_embed',        // official embed explicitly offered by rights holder (e.g. their YouTube live)
  'partnership_required',  // needs commercial agreement before activation
  'subscription_required', // viewer needs own subscription with the provider
  'region_unavailable',    // documented as unavailable in user's region
  'unconfirmed',           // not verified – never activated automatically
] as const;
export type RightsStatus = (typeof RIGHTS_STATUSES)[number];

/** Rights statuses that may be activated for playback. */
export const PLAYABLE_RIGHTS: readonly RightsStatus[] = ['public_authorized', 'official_embed'];

export const HEALTH_STATUSES = [
  'online', 'degraded', 'offline', 'auth_required', 'region_restricted', 'license_required', 'unknown',
] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

export const ROLES = ['user', 'support', 'analyst', 'content_manager', 'admin', 'super_admin'] as const;
export type Role = (typeof ROLES)[number];

export const PLAN_CODES = ['free', 'premium', 'family'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

export const CURRENCIES = ['EUR', 'RON', 'ILS'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const TIMEZONES = ['Asia/Jerusalem', 'Europe/Bucharest'] as const;
