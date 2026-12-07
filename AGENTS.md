# Notes for AI agents and contributors

## Non‑negotiable rules

1. Never add stream URLs that are not published by the rights holder. No IPTV lists, no scraped tokens, no credentials,
   no DRM removal, no VPN/geo‑bypass logic, no restreaming or transcoding on our servers.
2. Only `public_authorized` and `official_embed` sources may be enabled. Record the evidence in the source notes and
   the license register. If unsure, leave the source disabled and say so.
3. Do not mark anything as working unless you ran it. Do not invent benchmark numbers; put raw results in
   `docs/benchmarks/` and summarise them in PERFORMANCE_REPORT.md.
4. No secrets in the repository. New configuration goes into `.env.example` with an empty value and a comment.
5. Real payments, paid services, production deploys and real credentials need the owner's explicit approval.
6. The API must never become an open proxy: outbound requests only through `safeFetch` (allowlist + public IPs).

## Conventions

- TypeScript strict; shared enums, schemas and access rules live in `packages/shared` (change them there first).
- Validation with Zod 4 on every API input; route schemas generate the OpenAPI document (`pnpm --filter @israeltv/api openapi`).
- New UI strings go into **all six** locales in `apps/web/src/i18n/messages.ts` (a test enforces it). Use logical CSS
  properties (`ms-`, `me-`, `start-`, `end-`) so RTL works.
- Do not read browser‑only APIs or the clock during render in SSR'd components; use an effect or a client‑only view.
- Admin UI is English‑only; permissions are enforced by the API, the UI only hides controls.
- Commits: one per phase or coherent change, message explains why.

## Commands

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Dev (web + API) | `pnpm dev` (worker: `pnpm --filter @israeltv/api dev:worker`) |
| DB | `pnpm db:migrate`, `pnpm db:seed`; schema change → `pnpm --filter @israeltv/api db:generate` |
| Checks | `pnpm lint && pnpm typecheck && pnpm test` |
| E2E | `pnpm test:e2e` (set `PW_CHROMIUM_PATH` to use a system Chromium; `E2E_NO_EXTERNAL_MEDIA=1` without internet) |
| Containers | `docker compose up -d --build` |

Keep PROGRESS.md up to date at the end of each work session.
