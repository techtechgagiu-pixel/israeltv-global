# Architecture

## Overview

```
 Browser / TV / PWA ──HTTPS──► Cloudflare (planned) ──► web (Next.js) ──/api/v1/*──► api (Fastify) ──► PostgreSQL
        │                                                   (SSR fetch)                   │   ▲         Redis
        │                                                                                 │   └── worker (BullMQ)
        └──────────── video segments directly from the rights holder's CDN / official embed ──────────────┘
```

Video never passes through our servers. The API only stores metadata about sources and decides whether a viewer may play
one; the browser fetches the stream itself. This keeps us out of retransmission and keeps infrastructure costs flat.

## Monorepo

pnpm workspaces, strict TypeScript 5.9 everywhere (`noUncheckedIndexedAccess`).

| Package | Role |
|---|---|
| `packages/shared` | Single source of truth for enums (locales, categories, rights statuses, roles, plans), Zod 4 input schemas, `ROLE_PERMISSIONS`, `decideSourceAccess`, failover ordering, HLS/DASH manifest analysis, time‑zone helpers. Consumed as TS source (Next `transpilePackages`; tsup bundles it into the API) |
| `apps/api` | Fastify 5 + `fastify-type-provider-zod` (OpenAPI from the same schemas), Drizzle ORM, ioredis, BullMQ, Stripe SDK, `@simplewebauthn/server`, `@node-rs/argon2`, prom-client, pino, optional OpenTelemetry |
| `apps/web` | Next.js 15 App Router, React 19, Tailwind 3 with hand‑written shadcn‑style components on Radix, TanStack Query, Zustand (persisted prefs), Framer Motion, hls.js, Shaka Player 5, Service Worker |

## API (`apps/api`)

- **Modules:** `auth`, `catalog` (channels, home, EPG, playback telemetry, flags, plans), `me` (preferences, profiles,
  favourites, history, reminders, sessions, GDPR), `admin`, `billing`, `ai`, `events` (SSE).
- **Sessions:** a random opaque token in an HttpOnly cookie `itv_session` (SameSite=Lax, Secure in production). Only
  its SHA‑256 is stored. CSRF: a per‑session token sent in `x-csrf-token`, plus an `Origin` check against
  `APP_ORIGIN`. The Stripe webhook is exempt and verified by signature.
- **Authorization:** `requirePermission(perm)` against `ROLE_PERMISSIONS`. The web hides controls but never relies on that.
- **Access decision:** `decideSourceAccess` (shared) combines the source's rights status (only `public_authorized` and
  `official_embed` are playable), region allow/block lists (viewer country from `CF-IPCountry` when `TRUST_PROXY=true`,
  otherwise `DEFAULT_COUNTRY`), the channel's minimum plan, and the source's enabled flag. Restrictions are respected,
  never bypassed.
- **Client IP:** `clientIp()` uses `CF-Connecting-IP` behind Cloudflare, otherwise the socket address. `X-Forwarded-For`
  is never trusted.
- **Caching:** Redis read‑through cache for catalog responses, invalidated on admin writes.
- **Observability:** pino JSON logs with secret redaction, `/metrics` (Prometheus: HTTP latency histogram, source
  health, open alerts, Node runtime), `/healthz`, `/readyz` (DB + Redis), optional OTLP traces.

### Worker (`src/worker.ts`)

BullMQ job schedulers: `health-sweep` (every `HEALTH_CHECK_INTERVAL_SEC`), `epg-import-all`, `epg-demo` (6 h),
`epg-prune` (24 h), `reminders` (1 min).

### Health monitor

`safeFetch` only allows `https`, hosts on the allowlist (built from configured sources plus `OUTBOUND_HOST_ALLOWLIST`),
public IP addresses (DNS is resolved and private, loopback and link‑local ranges are rejected), manual redirects
re‑validated at each hop, and a response size cap. An HLS check loads the master playlist, the lowest variant, then
HEADs the last segment; DASH manifests are parsed for validity and DRM. Status is one of
`online, degraded, offline, auth_required, region_restricted, license_required, unknown`. A source becomes `offline`
only after 2 consecutive failures (hysteresis). Changes are written to `health_checks`, raise `admin_alerts`, and are
published on Redis `health` → SSE `/v1/events`, which the player uses to fail over immediately.

### Data model (PostgreSQL, Drizzle migrations in `apps/api/drizzle`)

users, oauth_accounts, passkeys, sessions, auth_tokens, profiles · channels, channel_sources (+ health fields),
health_checks, licenses · epg_sources, programmes (unique channel+start, full‑text index) · favorites, watch_history,
reminders · plans, plan_prices, subscriptions, invoices, webhook_events (idempotency) · feature_flags, notifications,
admin_alerts, audit_logs, playback_events.

## Web (`apps/web`)

- **Same‑origin API:** Next rewrites only `/api/v1/*` to the API, so cookies are first‑party and internal endpoints
  (`/metrics`, `/docs`, `/readyz`) are not reachable through the public origin.
- **Rendering:** the root layout reads the `itv_locale` cookie and sets `<html lang dir>` on the server. The watch page
  is server‑rendered with prefetched channel data (React Query `initialData`) and per‑channel metadata. Views that
  depend on the clock or the stored time zone (guide) render client‑only behind same‑size skeletons, so there is no
  hydration mismatch or layout shift.
- **Player engine (`src/player`):** `policy.ts` holds pure, unit‑tested decisions (adapter choice, backoff, bitrate cap
  on weak networks, MultiView limits by device and plan). `engine.ts` (`PlayerEngine`) loads hls.js or Shaka on demand,
  retries with exponential backoff and jitter (4 per source), fails over immediately on permanent errors, treats a 12 s
  stall as a failure, reports telemetry (start, heartbeat, stall, quality, error, stop) and releases all resources on
  destroy.
- **State:** TanStack Query for server state; Zustand `itv-prefs` (persisted) for volume, time zone, local favourites,
  recent channels, active profile.
- **PWA:** manifest, icons, `sw.js` (network‑first with offline fallback for catalog/EPG GETs, stale‑while‑revalidate for
  static assets, never intercepts media, SSE or other API calls),
  offline page.
- **i18n:** typed dictionaries (`MessageKey`) for 6 locales. A unit test checks every key and placeholder exists in
  every locale.

## Testing strategy

Unit (pure policies, schemas, manifest parsing, i18n completeness) → integration (API against real PostgreSQL/Redis
with `app.inject`) → E2E (Playwright against the running app, including real playback of the demo streams, network
emulation and axe) → load (k6). CI runs all of these plus dependency audit, secret scanning and image builds.
