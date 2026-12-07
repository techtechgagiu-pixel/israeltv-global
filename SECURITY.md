# Security

Reporting: please email the maintainers (address to be published before launch). Do not open public issues for
vulnerabilities.

## Controls in place (verified by tests where noted)

| Risk (OWASP) | Control | Evidence |
|---|---|---|
| Broken access control (A01) | Every admin route uses `requirePermission`; roles map to explicit permission sets in `packages/shared/src/permissions.ts`; users cannot change their own role or lock themselves | API tests for 401/403, E2E "admin area forbidden for regular users" |
| Cryptographic failures (A02) | argon2id passwords; session tokens are 256‑bit random, stored as SHA‑256; TOTP secrets encrypted with AES‑256‑GCM (key derived from `SESSION_SECRET`); HSTS; Secure cookies in production | Unit tests for crypto helpers |
| Injection (A03) | Drizzle parameterised queries; `ILIKE` input escaped; Zod validation on every body, query and param; CSV exports neutralise `= + - @` (formula injection) | API tests |
| Insecure design (A04) | Rights model: only `public_authorized` / `official_embed` sources can be enabled or played; the server decides access, not the client | Tests for `decideSourceAccess` and admin enable rule |
| Misconfiguration (A05) | Helmet; strict CSP from Next (`frame-ancestors 'none'`, explicit media/frame/script sources); production refuses the default `SESSION_SECRET`; live Stripe keys refused unless `STRIPE_LIVE_ENABLED=true`; internal endpoints (`/metrics`, `/docs`, `/readyz`) not proxied by the web origin; optional bearer token for `/metrics` | E2E header and proxy tests |
| Vulnerable components (A06) | `pnpm audit --audit-level high` in CI, Dependabot, pnpm overrides for vulnerable transitive deps | `pnpm audit`: 0 known vulnerabilities (2026‑12‑07) |
| Authentication failures (A07) | Rate limits (global 300/min/IP; 10/min on auth endpoints); account lockout after 8 failures for 15 min; uniform timing for unknown emails (dummy argon2 verify); generic error messages; MFA (TOTP) and passkeys; session revocation on password reset; device limits per plan | API tests, k6 auth script |
| Integrity failures (A08) | Stripe webhooks verified by signature and processed idempotently (`webhook_events`); lockfile frozen in CI and images | API tests |
| Logging failures (A09) | Structured pino logs with redaction of cookies, authorization headers, passwords and tokens; audit log for every admin write and data export | — |
| SSRF (A10) | Health checks and EPG imports go through `safeFetch`: https only, host allowlist, DNS resolution with private/loopback/link‑local/CGNAT rejection, manual redirects re‑validated, size and time limits. The API never fetches arbitrary user URLs and is not an open proxy | Unit tests for `isPrivateIp` and `assertUrlAllowed` |
| CSRF | Per‑session token in `x-csrf-token` + `Origin` check against `APP_ORIGIN`; SameSite=Lax cookies | API tests |
| Credential stuffing | Per‑IP limits, per‑account lockout, no user enumeration on login/register/reset | API tests |
| Client IP spoofing | Client IP comes from `CF-Connecting-IP` only when `TRUST_PROXY=true`; `X-Forwarded-For` is never trusted | API test |

## Privacy (GDPR)

- Data export (JSON, `/v1/me/export`) and account deletion (`/v1/me/delete`, requires password) from Account → Privacy.
- Watch history can be cleared at any time; playback telemetry stores no IP address.
- No third‑party analytics or advertising trackers. YouTube embeds load only when the viewer opens such a channel.
- Before launch: privacy policy, cookie notice (only strictly necessary cookies are used today), records of processing,
  DPA with hosting/Stripe/email providers, retention schedule (playback events: 90 days proposed).

## Secrets

No secrets are committed. `.env` is git‑ignored; `.env.example` lists every variable with empty values. CI runs
gitleaks. Docker builds accept an extra CA only as a BuildKit secret (never stored in a layer).

## Known gaps

- Apple sign‑in is not implemented (returns 501).
- Email delivery is not wired to a provider yet (messages are logged when `SMTP_URL` is empty), so email verification
  and password reset links are not delivered in this state.
- No WAF/bot rules yet (planned with Cloudflare).
- A security review by a third party has not been done.

## Dependency policy

High and critical advisories fail CI. Transitive fixes use `overrides` in `pnpm-workspace.yaml` with a comment and are
removed once the parent package ships the fix. Current overrides: `next>postcss ^8.5.23`,
`@esbuild-kit/core-utils>esbuild ^0.25.0` (dev tool only).
