# Deployment

> Publishing to production, paid services and real credentials all require the owner's approval. Nothing in this
> repository deploys automatically.

## Topology (recommended first production setup)

One VM (e.g. 4 vCPU / 8 GB in an EU region) running `docker compose`, behind Cloudflare:

- Cloudflare proxies **only** the web origin (port 3000). Use a Cloudflare Tunnel or a firewall that only accepts
  Cloudflare IP ranges, so `CF-Connecting-IP` and `CF-IPCountry` cannot be forged.
- The API (4000), PostgreSQL, Redis, Prometheus and Grafana are **not** exposed publicly (compose binds them to
  127.0.0.1 or keeps them on the internal network). The web container reaches the API at `http://api:4000`.
- Managed PostgreSQL with backups and point‑in‑time recovery is preferable to the bundled container for production.

## Configuration

Copy `.env.example` to `.env` on the server and fill in:

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` (set by compose) |
| `APP_ORIGIN` | `https://<your-domain>` (used for CSRF origin checks and links in emails) |
| `API_PUBLIC_URL` | `https://<your-domain>/api` |
| `SESSION_SECRET` | 64 random characters (`openssl rand -base64 48`). Changing it logs everyone out and makes stored TOTP secrets unreadable |
| `TRUST_PROXY` | `true` only when behind Cloudflare as described above |
| `DEFAULT_COUNTRY` | Used only when `TRUST_PROXY=false` |
| `POSTGRES_PASSWORD` | Strong password (bundled PostgreSQL) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | First super admin; change the password after first login and enable MFA |
| `METRICS_TOKEN` | Random token; put the same value in `infra/prometheus/metrics_token` and enable `authorization` in `prometheus.yml` |
| `OUTBOUND_HOST_ALLOWLIST` | Extra hosts the health monitor / EPG importer may contact (source hosts are added automatically) |
| `SMTP_URL`, `MAIL_FROM` | Transactional email provider (required for verification and password reset emails) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | **Test keys** (`sk_test_…`). Live keys are rejected unless `STRIPE_LIVE_ENABLED=true`, which needs owner approval |
| `GOOGLE_CLIENT_ID/SECRET` | Optional; redirect URI `https://<domain>/api/v1/auth/oauth/google/callback` |
| `WEBAUTHN_RP_ID` | Your domain (passkeys are bound to it) |
| `AI_PROVIDER` | `none` (default), `openrouter` or `ollama` |

## First deployment

```bash
docker compose build
```

```bash
docker compose up -d
```

The `migrate` service applies migrations and the idempotent seed, then exits; `api`, `worker` and `web` start after it.
Check:

```bash
docker compose ps
```

```bash
curl -s http://127.0.0.1:4000/readyz
```

Observability (optional):

```bash
docker compose --profile observability up -d
```

Grafana is on `127.0.0.1:3001` (tunnel it over SSH); the "IsraelTV API" dashboard is provisioned.

## Updates and rollback

Build new images, then `docker compose up -d`. Migrations are forward‑only; take a database backup before every
deploy (`pg_dump -Fc`). To roll back, redeploy the previous image tags; only roll back the schema from a backup.

## Low-cost setup: Render free + Cloudflare Worker

`render.yaml` describes PostgreSQL, Key Value, `israeltv-api` and `israeltv-web` on Render's free plans
(single-instance mode: `RUN_MIGRATIONS_ON_START=true`, `RUN_JOBS_IN_API=true`). The public hostname is served by the
Cloudflare Worker in `infra/cloudflare/edge-worker.js`:

```
viewer ─▶ Worker (tv.example.org) ─▶ israeltv-web.onrender.com ─/api/v1─▶ israeltv-api.onrender.com
```

Behind a Worker every request reaches Render from a Cloudflare egress address, so the Worker passes the viewer's
`CF-Connecting-IP` and country as `x-itv-client-ip` / `x-itv-client-country`, authenticated with `x-itv-edge-key`
(`EDGE_PROXY_SECRET`). The web forwards them to the API; the API trusts them only with the right key, otherwise it
falls back to `CF-Connecting-IP` (`TRUST_PROXY`) or the socket. Without this, rate limits and login lockouts would
be shared by every viewer. The web redirects requests without the key (the bare `onrender.com` hostname) to
`PUBLIC_ORIGIN`.

| Service | Variables |
| --- | --- |
| API | `APP_ORIGIN` and `API_PUBLIC_URL` = public origin, `WEBAUTHN_RP_ID` = public hostname, `EDGE_PROXY_SECRET`, `SEED_ADMIN_*` |
| Web | `API_INTERNAL_URL` = API onrender URL (build arg and runtime), `EDGE_PROXY_SECRET`, `PUBLIC_ORIGIN` |
| Worker | `ORIGIN` = web onrender URL, secret `EDGE_PROXY_SECRET` |

Free-plan limits: services sleep after ~15 min idle (first request then takes ~1 min), free PostgreSQL expires after
30 days, Workers Free allows 100,000 requests/day. Verified locally (2026-12-07): the Worker run through a Node
adapter in front of production builds of web and API, separate rate-limit buckets per simulated viewer IP, redirect
of direct hits, and the Playwright suite 32/32 through the Worker. Deployed the same way at https://tv.noventra.ro
(Render Blueprint `israeltv-global`, Worker `israeltv-edge` on a Workers Custom Domain); see PROGRESS.md.

## Stripe webhooks

Endpoint: `https://<domain>/api/v1/billing/webhook`. Events: `checkout.session.completed`,
`customer.subscription.created|updated|deleted`, `invoice.finalized`, `invoice.paid`, `invoice.payment_failed`. Test locally with the
Stripe CLI (`stripe listen --forward-to localhost:3000/api/v1/billing/webhook`).

## Building images behind a TLS‑intercepting proxy

```bash
docker build --secret id=extra_ca,src=/path/to/corporate-ca.pem -f infra/docker/api.Dockerfile -t israeltv-api .
```

The CA is mounted only for the install step and is not stored in the image.

## Operational notes

- The health monitor connects directly to the vetted IP address of each source (SSRF protection), so it needs direct
  outbound HTTPS; it does not work through an HTTP forward proxy.
- Rate limits are stored in Redis, so they are shared by all API replicas.
- The worker can run as a single replica; BullMQ job schedulers are idempotent across restarts.

## Verified in this repository (2026‑12‑07)

Images for api/worker and web built with Docker 29.9 and started via compose (PostgreSQL and Redis came from the host
because Docker Hub rate‑limited anonymous pulls in the build environment). Migrations and seed ran, `/readyz`
reported DB and Redis healthy, worker jobs ran, and the Playwright suite passed 32/32 against the containers.
Not verified: a real cloud VM, Cloudflare, TLS certificates, managed PostgreSQL, email and Stripe with real test keys.
