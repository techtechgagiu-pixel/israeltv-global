# IsraelTV Global

A web platform (PWA) for watching Israeli television **legally** from abroad, starting with Israelis in Romania and then
the rest of Europe. It aggregates channels whose rights holders allow it (public streams and official embeds), adds a
7‑day TV guide, MultiView, profiles and subscriptions, and labels everything else honestly as "license required".

> **Status (2026‑12‑07): working MVP, not launched.** Only demo streams (open test content) and official YouTube
> embeds are playable today. No Israeli broadcaster has licensed its stream to this project yet. See
> [CHANNEL_SOURCES.md](CHANNEL_SOURCES.md) and [LICENSE_REGISTER.md](LICENSE_REGISTER.md).

## What works

| Area | State |
|---|---|
| Web app (Next.js 15, React 19) | Home rails, watch page with channel sidebar, TV guide, MultiView (1/2/4), TV Mode for remotes, search, plans, account, support, sources transparency page |
| Languages | Hebrew (default), English, Romanian, Russian, French, Arabic; full RTL for he/ar |
| Player | hls.js (HLS), Shaka (DASH), native (Safari HLS / MP4 / audio), official YouTube embeds; ABR, audio and subtitle tracks, PiP, AirPlay, Chromecast (Chromium), Media Session, retries with backoff, failover between sources, stats overlay |
| Accounts | Email + password (argon2id), email verification, password reset, TOTP MFA, passkeys (WebAuthn), Google sign‑in (OIDC), sessions/devices, profiles with parental rating, favourites, history, reminders, GDPR export and deletion |
| Billing | Stripe Checkout in **test mode** (EUR/RON/ILS, monthly/yearly, trial, coupons, portal, webhooks). Disabled until Stripe test keys are set. Live keys are refused unless `STRIPE_LIVE_ENABLED=true` |
| Admin | Role‑based console (Super Admin, Admin, Content Manager, Support, Analyst): channels/sources CRUD, health monitor and alerts, EPG/XMLTV, license register, users and roles, plans, analytics, flags, notifications, audit log, CSV reports |
| Health monitor | SSRF‑safe probes of HLS/DASH sources (manifest + segment), DRM detection, hysteresis, alerts, live updates over SSE |
| AI (optional) | Natural‑language search hints, support assistant, EPG translation via OpenRouter or Ollama. Everything works without AI (FAQ fallback) |

Not implemented / not verified: Apple sign‑in (endpoint returns 501 until configured), S3 uploads (variables reserved),
real email delivery (logged when `SMTP_URL` is empty), Stripe flows against a real Stripe test account (no keys in this
environment), YouTube embed playback (YouTube is unreachable from the build environment). Details in [PROGRESS.md](PROGRESS.md).

## Quick start (local development)

Requirements: Node 22+, pnpm 10, PostgreSQL 16, Redis 7.

```bash
cp .env.example .env   # then set SESSION_SECRET (32+ chars) and SEED_ADMIN_PASSWORD
```

```bash
pnpm install
```

```bash
pnpm db:migrate && pnpm db:seed
```

```bash
pnpm dev
```

Web: http://localhost:3000 · API: http://localhost:4000 · OpenAPI UI: http://localhost:4000/docs.
Run the background worker (health checks, EPG import, reminders) in another terminal:

```bash
pnpm --filter @israeltv/api dev:worker
```

Full stack in containers (PostgreSQL, Redis, migrations + seed, API, worker, web):

```bash
docker compose up -d --build
```

## Tests

| Command | What runs |
|---|---|
| `pnpm lint` | ESLint (TypeScript, React hooks, Next rules) |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm test` | Unit + integration: shared (18), web (23), API (38, against real PostgreSQL/Redis) |
| `pnpm test:e2e` | Playwright (32): playback, RTL, auth, admin, offline/3G/network loss, axe accessibility, mobile layout |
| `k6 run tests/k6/catalog.js` | Load tests (see [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md)) |

## Repository layout

```
apps/api        Fastify API + BullMQ worker (Drizzle/PostgreSQL, Redis)
apps/web        Next.js PWA
packages/shared Zod schemas, enums, permissions, access rules, manifest analysis, time helpers
infra/          Dockerfiles, Prometheus, Grafana
tests/k6        Load tests
docs/           OpenAPI document, raw benchmark results
```

## Documents

[ARCHITECTURE](ARCHITECTURE.md) · [SECURITY](SECURITY.md) · [DEPLOYMENT](DEPLOYMENT.md) ·
[CHANNEL_SOURCES](CHANNEL_SOURCES.md) · [LICENSE_REGISTER](LICENSE_REGISTER.md) · [PERFORMANCE_REPORT](PERFORMANCE_REPORT.md) ·
[BUSINESS_PLAN](BUSINESS_PLAN.md) · [ROADMAP](ROADMAP.md) · [PROGRESS](PROGRESS.md) · [AGENTS](AGENTS.md)

## Legal principles

The platform never uses pirated IPTV lists, unauthorized credentials, DRM removal or geo‑restriction circumvention, and
never restreams or transcodes content on its own infrastructure without rights. Video goes from the rights holder's
CDN (or the official embed) straight to the viewer. Channel logos are not shown until licensed; generated monograms are
used instead.
