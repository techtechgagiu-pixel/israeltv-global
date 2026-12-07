import { sql } from 'drizzle-orm';
import {
  bigserial, boolean, customType, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import {
  CATEGORIES, CURRENCIES, HEALTH_STATUSES, PLAN_CODES, RIGHTS_STATUSES, ROLES, SOURCE_TYPES,
} from '@israeltv/shared';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();

export const roleEnum = pgEnum('role', ROLES);
export const categoryEnum = pgEnum('category', CATEGORIES);
export const sourceTypeEnum = pgEnum('source_type', SOURCE_TYPES);
export const rightsEnum = pgEnum('rights_status', RIGHTS_STATUSES);
export const healthEnum = pgEnum('health_status', HEALTH_STATUSES);
export const planEnum = pgEnum('plan_code', PLAN_CODES);
export const currencyEnum = pgEnum('currency', CURRENCIES);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  role: roleEnum('role').notNull().default('user'),
  locale: text('locale').notNull().default('he'),
  timezone: text('timezone').notNull().default('Europe/Bucharest'),
  showIsraelTime: boolean('show_israel_time').notNull().default(true),
  emailVerifiedAt: ts('email_verified_at'),
  mfaSecret: text('mfa_secret'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: ts('locked_until'),
  stripeCustomerId: text('stripe_customer_id'),
  deletedAt: ts('deleted_at'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_email_uq').on(sql`lower(${t.email})`)]);

export const oauthAccounts = pgTable('oauth_accounts', {
  provider: text('provider').notNull(),
  providerUserId: text('provider_user_id').notNull(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.provider, t.providerUserId] })]);

export const passkeys = pgTable('passkeys', {
  id: text('id').primaryKey(), // base64url credential id
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  publicKey: bytea('public_key').notNull(),
  counter: integer('counter').notNull().default(0),
  transports: jsonb('transports').$type<string[]>().notNull().default([]),
  name: text('name').notNull().default('Passkey'),
  createdAt: createdAt(),
  lastUsedAt: ts('last_used_at'),
}, (t) => [index('passkeys_user_idx').on(t.userId)]);

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(), // sha256(token) – raw token only lives in the cookie
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  csrfToken: text('csrf_token').notNull(),
  userAgent: text('user_agent'),
  ip: text('ip'),
  deviceName: text('device_name'),
  createdAt: createdAt(),
  lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const authTokens = pgTable('auth_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: text('type').notNull(), // password_reset | email_verify | webauthn_challenge
  tokenHash: text('token_hash').notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  payload: jsonb('payload').$type<Record<string, unknown>>(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('auth_tokens_hash_uq').on(t.tokenHash)]);

export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  isKids: boolean('is_kids').notNull().default(false),
  maxParentalRating: integer('max_parental_rating').notNull().default(18),
  avatarColor: text('avatar_color').notNull().default('#3b82f6'),
  createdAt: createdAt(),
}, (t) => [index('profiles_user_idx').on(t.userId)]);

export const channels = pgTable('channels', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  names: jsonb('names').$type<Record<string, string>>().notNull().default({}),
  description: jsonb('description').$type<Record<string, string>>().notNull().default({}),
  category: categoryEnum('category').notNull(),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  country: text('country').notNull().default('IL'),
  officialWebsite: text('official_website'),
  logoUrl: text('logo_url'),
  logoLicense: text('logo_license'),
  sortOrder: integer('sort_order').notNull().default(1000),
  isFeatured: boolean('is_featured').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  minPlan: planEnum('min_plan').notNull().default('free'),
  allowMultiview: boolean('allow_multiview').notNull().default(true),
  parentalRating: integer('parental_rating').notNull().default(0),
  epgChannelId: text('epg_channel_id'),
  researchNotes: text('research_notes'),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('channels_category_idx').on(t.category, t.sortOrder)]);

export const channelSources = pgTable('channel_sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  type: sourceTypeEnum('type').notNull(),
  url: text('url').notNull(),
  priority: integer('priority').notNull().default(100),
  rightsStatus: rightsEnum('rights_status').notNull(),
  drm: text('drm').notNull().default('none'),
  allowedRegions: jsonb('allowed_regions').$type<string[]>().notNull().default([]),
  blockedRegions: jsonb('blocked_regions').$type<string[]>().notNull().default([]),
  requiresAuth: boolean('requires_auth').notNull().default(false),
  isEnabled: boolean('is_enabled').notNull().default(false),
  monitor: boolean('monitor').notNull().default(true),
  notes: text('notes'),
  healthStatus: healthEnum('health_status').notNull().default('unknown'),
  lastCheckedAt: ts('last_checked_at'),
  lastLatencyMs: integer('last_latency_ms'),
  lastError: text('last_error'),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('sources_channel_idx').on(t.channelId, t.priority)]);

export const healthChecks = pgTable('health_checks', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  sourceId: uuid('source_id').notNull().references(() => channelSources.id, { onDelete: 'cascade' }),
  status: healthEnum('status').notNull(),
  httpStatus: integer('http_status'),
  latencyMs: integer('latency_ms'),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('health_checks_source_time_idx').on(t.sourceId, t.createdAt)]);

export const licenses = pgTable('licenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  holder: text('holder').notNull(),
  scope: text('scope').notNull(),
  territories: jsonb('territories').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('researching'),
  validFrom: ts('valid_from'),
  validUntil: ts('valid_until'),
  allowsCatchup: boolean('allows_catchup').notNull().default(false),
  allowsMultiview: boolean('allows_multiview').notNull().default(true),
  maxConcurrentStreams: integer('max_concurrent_streams'),
  documentRef: text('document_ref'),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const epgSources = pgTable('epg_sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  format: text('format').notNull().default('xmltv'),
  /** xmltv channel id -> our channel slug */
  channelMap: jsonb('channel_map').$type<Record<string, string>>().notNull().default({}),
  isEnabled: boolean('is_enabled').notNull().default(true),
  rightsNote: text('rights_note'),
  lastImportedAt: ts('last_imported_at'),
  lastStatus: text('last_status'),
  createdAt: createdAt(),
});

export const programmes = pgTable('programmes', {
  id: uuid('id').primaryKey().defaultRandom(),
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  title: text('title').notNull(),
  titles: jsonb('titles').$type<Record<string, string>>().notNull().default({}),
  description: text('description'),
  category: text('category'),
  imageUrl: text('image_url'),
  rating: integer('rating'),
  isLive: boolean('is_live').notNull().default(false),
  origin: text('origin').notNull().default('manual'), // manual | xmltv:<sourceId> | demo
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('programmes_channel_start_uq').on(t.channelId, t.startsAt),
  index('programmes_time_idx').on(t.startsAt, t.endsAt),
  index('programmes_title_trgm_idx').using('gin', sql`to_tsvector('simple', ${t.title} || ' ' || coalesce(${t.description}, ''))`),
]);

export const favorites = pgTable('favorites', {
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.profileId, t.channelId] })]);

export const watchHistory = pgTable('watch_history', {
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  lastWatchedAt: ts('last_watched_at').notNull().defaultNow(),
  totalSeconds: integer('total_seconds').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.profileId, t.channelId] }), index('history_profile_time_idx').on(t.profileId, t.lastWatchedAt)]);

export const reminders = pgTable('reminders', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  programmeId: uuid('programme_id').notNull().references(() => programmes.id, { onDelete: 'cascade' }),
  notifiedAt: ts('notified_at'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('reminders_uq').on(t.profileId, t.programmeId)]);

export const plans = pgTable('plans', {
  code: planEnum('code').primaryKey(),
  name: text('name').notNull(),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  maxProfiles: integer('max_profiles').notNull(),
  maxDevices: integer('max_devices').notNull(),
  maxMultiview: integer('max_multiview').notNull(),
  trialDays: integer('trial_days').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const planPrices = pgTable('plan_prices', {
  id: uuid('id').primaryKey().defaultRandom(),
  planCode: planEnum('plan_code').notNull().references(() => plans.code, { onDelete: 'cascade' }),
  currency: currencyEnum('currency').notNull(),
  interval: text('interval').notNull(), // month | year
  amountMinor: integer('amount_minor').notNull(),
  stripePriceId: text('stripe_price_id'),
}, (t) => [uniqueIndex('plan_prices_uq').on(t.planCode, t.currency, t.interval)]);

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  planCode: planEnum('plan_code').notNull(),
  status: text('status').notNull(), // trialing | active | past_due | canceled | incomplete
  currency: currencyEnum('currency'),
  interval: text('interval'),
  stripeSubscriptionId: text('stripe_subscription_id').unique(),
  currentPeriodEnd: ts('current_period_end'),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('subscriptions_user_idx').on(t.userId)]);

export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(), // stripe invoice id
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  status: text('status').notNull(),
  hostedUrl: text('hosted_url'),
  pdfUrl: text('pdf_url'),
  createdAt: createdAt(),
});

export const webhookEvents = pgTable('webhook_events', {
  id: text('id').primaryKey(), // provider event id → idempotency
  provider: text('provider').notNull(),
  type: text('type').notNull(),
  processedAt: ts('processed_at').notNull().defaultNow(),
});

export const featureFlags = pgTable('feature_flags', {
  key: text('key').primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  description: text('description').notNull().default(''),
  rolloutPercent: integer('rollout_percent').notNull().default(100),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  audience: text('audience').notNull().default('all'), // all | premium | staff
  level: text('level').notNull().default('info'),
  isPublished: boolean('is_published').notNull().default(false),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export const adminAlerts = pgTable('admin_alerts', {
  id: uuid('id').primaryKey().defaultRandom(),
  channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'cascade' }),
  sourceId: uuid('source_id').references(() => channelSources.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  message: text('message').notNull(),
  acknowledgedAt: ts('acknowledged_at'),
  createdAt: createdAt(),
}, (t) => [index('alerts_time_idx').on(t.createdAt)]);

export const auditLogs = pgTable('audit_logs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type'),
  targetId: text('target_id'),
  meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
  ip: text('ip'),
  createdAt: createdAt(),
}, (t) => [index('audit_time_idx').on(t.createdAt), index('audit_actor_idx').on(t.actorId)]);

export const playbackEvents = pgTable('playback_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
  sourceId: uuid('source_id').references(() => channelSources.id, { onDelete: 'set null' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  sessionKey: text('session_key'),
  event: text('event').notNull(),
  startupMs: integer('startup_ms'),
  bitrateKbps: integer('bitrate_kbps'),
  droppedFrames: integer('dropped_frames'),
  bufferingMs: integer('buffering_ms'),
  liveLatencyMs: integer('live_latency_ms'),
  errorCode: text('error_code'),
  watchedSeconds: integer('watched_seconds'),
  country: text('country'),
  createdAt: createdAt(),
}, (t) => [index('playback_time_idx').on(t.createdAt), index('playback_channel_time_idx').on(t.channelId, t.createdAt)]);
