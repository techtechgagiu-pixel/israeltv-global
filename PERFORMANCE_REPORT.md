# Performance report

Only measured numbers are reported here. Raw outputs:
[docs/benchmarks/2026-12-07-k6.md](docs/benchmarks/2026-12-07-k6.md) and
[docs/benchmarks/2026-12-07-lighthouse.md](docs/benchmarks/2026-12-07-lighthouse.md).

## Test environment (important caveats)

- One cloud dev container (4 vCPU, 15 GB RAM). API, PostgreSQL 16, Redis 7, the Next.js server, k6 and Chromium all
  share it. There is no CDN, no Cloudflare and ~0 network latency.
- Results show the software's efficiency on one machine. They do **not** predict latency for real viewers in Romania
  or the EU, and video delivery is outside our servers by design.

## API load (k6 v1.4.2, production bundle)

| Scenario | Result |
|---|---|
| 50 virtual users, 1 s think time (home, channels, channel detail, 6 h EPG) | 16,388 requests, 0 errors; p95 home 4.8 ms, channels 4.3 ms, EPG 3.1 ms |
| 300 virtual users, same mix | 0 errors; p95 home 17.4 ms, channels 15.2 ms, EPG 12.2 ms; overall p95 19.7 ms |
| Login abuse (5 VUs × 60 bad logins) | All answered 401 or 429; rate limiter engaged; no 5xx |
| SSE fan‑out (200 VUs, 30 s) | 2,000/2,000 connections received the initial event |

Caveat: these runs used `NODE_ENV=test` only so k6 could spread users across simulated IPs (logging is disabled in that
mode), which slightly favours the numbers.

## Web (Lighthouse 12, production build)

| Page | Mobile perf | Desktop perf | Mobile LCP | Mobile TBT | CLS | A11y | SEO |
|---|---|---|---|---|---|---|---|
| Home | 73 | 99 | 3.4 s | 790 ms | 0 | 100 | 100 |
| TV guide | 81 | 100 | 3.4 s | 430 ms | 0 | 99 | 100 |
| Plans | 93 | 100 | 2.6 s | 210 ms | 0 | 100 | 100 |
| Watch (unlicensed channel) | 86 | 100 | 2.8 s | 410 ms | 0 | 100 | 100 |
| Watch (YouTube embed) | 88 | 100 | 2.9 s | 330 ms | 0 | 100 | 100 |
| Watch (live HLS) | 75 | 80 | 3.0 s | 800 ms | 0 | 100 | 100 |

Mobile = Lighthouse default simulation (mid‑range phone, 4× CPU slowdown, slow 4G).

### Targets

| Target | Status |
|---|---|
| CLS < 0.1 | **Met** on all measured pages (after fixing 0.97 → 0 on the watch page) |
| Accessibility: no serious/critical axe violations | **Met** on 8 audited page/locale combinations (Playwright + axe) |
| Desktop LCP < 2.5 s | **Met** except the live HLS page (3.8 s: LCP there is the first decoded video frame from a third‑party CDN) |
| Mobile LCP < 2.5 s | **Not met** (2.6–3.4 s) |
| Mobile TBT < 200 ms | **Not met** (210–800 ms) |
| Video start time, rebuffering ratio | **Not measured** in real conditions. The player reports startup time, stalls, bitrate and live latency per session to Admin → Analytics, so this can be measured in beta |

### Improvements made from these measurements

- Server‑rendered watch page with prefetched data: CLS 0.97 → 0, mobile performance 44 → 75 on the live page.
- Guide rendered client‑only behind same‑size skeletons: CLS 0.14 → 0, hydration error removed.
- Metadata emitted in `<head>`; SEO 90 → 100.

### Next steps (not yet done)

Reduce JavaScript on the home page (code‑split Framer Motion and the hero, defer the channel rails below the fold),
lazy‑load hls.js only after the first user interaction on low‑end devices, and measure on real devices and networks in
Romania during the beta.
