# Progress

Last updated: **2026‑12‑07**.

## Phases

| # | Phase | State |
|---|---|---|
| 1 | Research: channels, rights, market | Done (secondary sources; broadcaster sites unreachable from build env) |
| 2 | Monorepo, shared package, database schema, API core, auth, catalog, admin, billing, health, EPG | Done |
| 3–5 | Design system, app shell, PWA, player engine, home and watch pages | Done |
| 6–8 | Guide, MultiView, TV Mode, search, auth pages, account, plans, billing, support, sources page, admin console | Done |
| 9 | Tests: web unit, Playwright E2E (incl. axe, network, responsive), k6 | Done |
| 10 | Performance and hardening from measurements | Done (mobile targets not met, see PERFORMANCE_REPORT.md) |
| 11 | Docker, Compose, CI, observability, dependency security | Done |
| 12 | Documentation | Done |

## Verification status (what was actually run)

| Item | Result |
|---|---|
| `pnpm lint` | Pass |
| `pnpm typecheck` | Pass (shared, api, web) |
| Unit/integration tests | 79 pass (shared 18, web 23, api 38) |
| Playwright E2E | 32 pass against dev server and against the Docker containers |
| Real playback | Demo HLS live, HLS VOD, DASH VOD play in Chromium with decoded video; also on emulated 3G and after a network drop |
| Health monitor | All 6 demo sources online from the host (latency ~60–185 ms) |
| Docker | api/worker and web images build; compose stack runs (PostgreSQL/Redis from host because of Docker Hub rate limits) |
| `pnpm audit` | 0 known vulnerabilities |
| Lighthouse, k6 | Measured, see PERFORMANCE_REPORT.md |

## Not verified / not done

- YouTube embed playback (YouTube blocked in build environment). i24NEWS EN/FR enabled on 2 references each;
  i24NEWS HE and Knesset 99 disabled until verified.
- Stripe: tests cover the disabled state, webhook signature verification and rejection of unsigned webhooks. The
  subscription state machine (`handleStripeEvent`) and Checkout were not exercised against Stripe (no test account).
- Email delivery (no provider configured; messages are logged). Source‑offline alerts go to `ADMIN_ALERT_EMAIL` via the
  same mailer and to `ALERT_WEBHOOK_URL` for featured channels; neither delivery was tested against a real endpoint.
- Google OIDC against real Google (needs client credentials); Apple sign‑in not implemented.
- Passkeys: only registration‑options generation is tested; full registration/login not tested with an authenticator.
- Chromecast and AirPlay (need real devices; the Cast SDK host is blocked here).
- Smart TV browsers and Android TV.
- Safari/Firefox/Edge: E2E runs on Chromium only so far.
- Deployment to a real server, Cloudflare, TLS.

## Next actions

See ROADMAP.md → "Before a closed beta". Items marked ★ need the owner's decision or accounts.
