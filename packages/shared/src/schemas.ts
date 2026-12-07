import { z } from 'zod';
import { CATEGORIES, HEALTH_STATUSES, LOCALES, PLAN_CODES, RIGHTS_STATUSES, ROLES, SOURCE_TYPES, CURRENCIES } from './enums';

const slug = z.string().min(2).max(64).regex(/^[a-z0-9-]+$/, 'lowercase letters, digits and dashes');
const httpsUrl = z.string().url().max(2048).refine((u) => u.startsWith('https://'), 'must be https');

export const localizedText = z.partialRecord(z.enum(LOCALES), z.string().max(2000)).default({});

export const channelInput = z.object({
  slug,
  name: z.string().min(1).max(120),
  names: localizedText,
  description: localizedText,
  category: z.enum(CATEGORIES),
  languages: z.array(z.string().min(2).max(8)).min(1).max(8),
  country: z.string().length(2).default('IL'),
  officialWebsite: httpsUrl.nullable().optional(),
  logoUrl: z.string().max(2048).nullable().optional(),
  logoLicense: z.string().max(500).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100000).default(1000),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  minPlan: z.enum(PLAN_CODES).default('free'),
  allowMultiview: z.boolean().default(true),
  parentalRating: z.number().int().min(0).max(18).default(0),
  epgChannelId: z.string().max(120).nullable().optional(),
  researchNotes: z.string().max(5000).nullable().optional(),
});
export type ChannelInput = z.infer<typeof channelInput>;

export const sourceInput = z.object({
  channelId: z.string().uuid(),
  label: z.string().min(1).max(120),
  type: z.enum(SOURCE_TYPES),
  url: httpsUrl,
  priority: z.number().int().min(0).max(1000).default(100),
  rightsStatus: z.enum(RIGHTS_STATUSES),
  drm: z.enum(['none', 'widevine', 'playready', 'fairplay', 'multi']).default('none'),
  /** ISO-3166 alpha-2 allowlist. Empty = worldwide (as declared by rights holder). */
  allowedRegions: z.array(z.string().length(2)).default([]),
  blockedRegions: z.array(z.string().length(2)).default([]),
  requiresAuth: z.boolean().default(false),
  isEnabled: z.boolean().default(false),
  monitor: z.boolean().default(true),
  notes: z.string().max(5000).nullable().optional(),
});
export type SourceInput = z.infer<typeof sourceInput>;

export const licenseInput = z.object({
  channelId: z.string().uuid(),
  holder: z.string().min(1).max(200),
  scope: z.string().min(1).max(500),
  territories: z.array(z.string().length(2)).default([]),
  status: z.enum(['researching', 'negotiating', 'active', 'expired', 'rejected']),
  validFrom: z.string().datetime().nullable().optional(),
  validUntil: z.string().datetime().nullable().optional(),
  allowsCatchup: z.boolean().default(false),
  allowsMultiview: z.boolean().default(true),
  maxConcurrentStreams: z.number().int().min(0).max(100).nullable().optional(),
  documentRef: z.string().max(500).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

const password = z.string().min(10, 'min 10 characters').max(256);
export const registerInput = z.object({
  email: z.string().email().max(254).transform((e) => e.toLowerCase().trim()),
  password,
  displayName: z.string().min(1).max(80),
  locale: z.enum(LOCALES).default('he'),
});
export const loginInput = z.object({
  email: z.string().email().max(254).transform((e) => e.toLowerCase().trim()),
  password: z.string().min(1).max(256),
  totp: z.string().regex(/^\d{6}$/).optional(),
});
export const resetRequestInput = z.object({ email: z.string().email().max(254).transform((e) => e.toLowerCase().trim()) });
export const resetConfirmInput = z.object({ token: z.string().min(20).max(200), password });
export const profileInput = z.object({
  name: z.string().min(1).max(40),
  isKids: z.boolean().default(false),
  maxParentalRating: z.number().int().min(0).max(18).default(18),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3b82f6'),
});
export const preferencesInput = z.object({
  locale: z.enum(LOCALES).optional(),
  timezone: z.string().max(64).optional(),
  showIsraelTime: z.boolean().optional(),
});

export const planInput = z.object({
  code: z.enum(PLAN_CODES),
  name: z.string().min(1).max(80),
  features: z.array(z.string().max(80)).default([]),
  maxProfiles: z.number().int().min(1).max(10),
  maxDevices: z.number().int().min(1).max(20),
  maxMultiview: z.number().int().min(1).max(4),
  trialDays: z.number().int().min(0).max(90).default(0),
  isActive: z.boolean().default(true),
  prices: z.array(z.object({
    currency: z.enum(CURRENCIES),
    interval: z.enum(['month', 'year']),
    amountMinor: z.number().int().min(0),
    stripePriceId: z.string().max(120).nullable().optional(),
  })).default([]),
});

export const checkoutInput = z.object({
  plan: z.enum(['premium', 'family']),
  currency: z.enum(CURRENCIES),
  interval: z.enum(['month', 'year']),
  coupon: z.string().max(64).optional(),
});

export const playbackEventInput = z.object({
  channelId: z.string().uuid(),
  sourceId: z.string().uuid().nullable().optional(),
  event: z.enum(['start', 'stop', 'error', 'stall', 'quality', 'heartbeat']),
  startupMs: z.number().int().min(0).max(600000).optional(),
  bitrateKbps: z.number().int().min(0).max(200000).optional(),
  droppedFrames: z.number().int().min(0).max(10_000_000).optional(),
  bufferingMs: z.number().int().min(0).max(36_000_000).optional(),
  liveLatencyMs: z.number().int().min(0).max(36_000_000).optional(),
  errorCode: z.string().max(80).optional(),
  watchedSeconds: z.number().int().min(0).max(86400).optional(),
});
export type PlaybackEventInput = z.infer<typeof playbackEventInput>;

export const featureFlagInput = z.object({
  key: z.string().regex(/^[a-z0-9_.-]{2,64}$/),
  enabled: z.boolean(),
  description: z.string().max(500).default(''),
  rolloutPercent: z.number().int().min(0).max(100).default(100),
});

export const roleUpdateInput = z.object({ role: z.enum(ROLES) });
export const healthStatusSchema = z.enum(HEALTH_STATUSES);
