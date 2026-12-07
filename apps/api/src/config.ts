import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().default('postgres://israeltv:israeltv@localhost:5432/israeltv'),
  DATABASE_POOL_MAX: z.coerce.number().int().default(20),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  APP_ORIGIN: z.string().url().default('http://localhost:3000'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be ≥32 chars'),
  SESSION_TTL_DAYS: z.coerce.number().int().default(30),
  COOKIE_SECURE: bool.optional(),
  /** Trust X-Forwarded-* / CF-IPCountry only behind a known proxy (Cloudflare). */
  TRUST_PROXY: bool.prefault('false'),
  /**
   * Shared secret of our own edge proxy (Cloudflare Worker, infra/cloudflare/edge-worker.js). Requests carrying it in
   * x-itv-edge-key have their x-itv-client-ip / x-itv-client-country trusted. Unset = those headers are ignored.
   */
  EDGE_PROXY_SECRET: z.string().min(32, 'EDGE_PROXY_SECRET must be ≥32 chars').optional(),
  /** Run migrations + idempotent seed when the API starts (hosts without a pre-deploy step). */
  RUN_MIGRATIONS_ON_START: bool.prefault('false'),
  /** Run the BullMQ jobs inside the API process instead of a separate worker. */
  RUN_JOBS_IN_API: bool.prefault('false'),
  /** Country assumed in dev when no CF-IPCountry header is present. */
  DEFAULT_COUNTRY: z.string().length(2).default('RO'),
  // Health monitor
  HEALTH_CHECK_INTERVAL_SEC: z.coerce.number().int().min(60).default(300),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().default(8000),
  /** Comma separated host allowlist for outbound checks; empty = derived from configured sources only. */
  OUTBOUND_HOST_ALLOWLIST: z.string().default(''),
  ADMIN_ALERT_EMAIL: z.string().email().optional(),
  ALERT_WEBHOOK_URL: z.string().url().optional(),
  // EPG
  EPG_REFRESH_INTERVAL_SEC: z.coerce.number().int().min(300).default(21600),
  // Stripe (test mode only unless STRIPE_LIVE_ENABLED explicitly approved)
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_LIVE_ENABLED: bool.prefault('false'),
  // OAuth / passkeys
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  APPLE_CLIENT_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z.string().optional(),
  WEBAUTHN_RP_ID: z.string().default('localhost'),
  WEBAUTHN_RP_NAME: z.string().default('IsraelTV Global'),
  // Email
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('IsraelTV Global <no-reply@localhost>'),
  // AI (optional)
  AI_PROVIDER: z.enum(['none', 'openrouter', 'ollama']).default('none'),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default('openrouter/auto'),
  OLLAMA_URL: z.string().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().default('llama3.1'),
  // Observability
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  METRICS_TOKEN: z.string().optional(),
  // Bootstrap
  SEED_ADMIN_EMAIL: z.string().email().default('admin@israeltv.local'),
  SEED_ADMIN_PASSWORD: z.string().min(10).default('ChangeMe-Admin-2026!'),
});

export type Config = z.infer<typeof schema> & { cookieSecure: boolean; isProd: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // empty strings in .env mean "unset"
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration:\n${msg}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === 'production';
  if (isProd && c.SESSION_SECRET.includes('change-me')) throw new Error('SESSION_SECRET must be changed in production');
  if (c.STRIPE_SECRET_KEY?.startsWith('sk_live_') && !c.STRIPE_LIVE_ENABLED)
    throw new Error('Live Stripe key supplied but STRIPE_LIVE_ENABLED=false. Live payments require explicit owner approval.');
  return { ...c, isProd, cookieSecure: c.COOKIE_SECURE ?? isProd };
}

export const config: Config = loadConfig();
