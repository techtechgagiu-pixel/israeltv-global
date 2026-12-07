# Lighthouse 12 — 2026-12-07 (raw results)

Production build (`next build` + `next start`) on the same 4 vCPU dev container, API on localhost, Chromium headless.
Mobile = Lighthouse default (simulated Moto G Power, 4× CPU slowdown, slow 4G throttling); desktop = `--preset=desktop`.
Single run per page (Lighthouse scores vary run to run by a few points). Columns: Performance | Accessibility | Best practices | SEO | FCP | LCP | TBT | CLS.

| Page | Mode | Perf | A11y | BP | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|---|
| `/` | mobile | 73 | 100 | 100 | 100 | 0.8 s | 3.4 s | 790 ms | 0 |
| `/` | desktop | 99 | 100 | 100 | 100 | 0.2 s | 0.7 s | 100 ms | 0 |
| `/guide` | mobile | 81 | 99 | 100 | 100 | 0.8 s | 3.4 s | 430 ms | 0 |
| `/guide` | desktop | 100 | 99 | 100 | 100 | 0.2 s | 0.8 s | 0 ms | 0 |
| `/plans` | mobile | 93 | 100 | 100 | 100 | 0.8 s | 2.6 s | 210 ms | 0 |
| `/plans` | desktop | 100 | 100 | 100 | 100 | 0.2 s | 0.6 s | 0 ms | 0 |
| `/watch/kan-11` | mobile | 86 | 100 | 100 | 100 | 0.8 s | 2.8 s | 410 ms | 0 |
| `/watch/kan-11` | desktop | 100 | 100 | 100 | 100 | 0.2 s | 0.6 s | 0 ms | 0 |
| `/watch/i24news-en` | mobile | 88 | 100 | 100 | 100 | 0.8 s | 2.9 s | 330 ms | 0 |
| `/watch/i24news-en` | desktop | 100 | 100 | 100 | 100 | 0.2 s | 0.6 s | 0 ms | 0 |
| `/watch/demo-live` | mobile | 75 | 100 | 96 | 100 | 0.9 s | 3.0 s | 800 ms | 0 |
| `/watch/demo-live` | desktop | 80 | 100 | 96 | 100 | 0.3 s | 3.8 s | 10 ms | 0 |

Notes
- `/watch/demo-live` loads hls.js and a live HLS stream from storage.googleapis.com; its LCP is the first decoded video frame.
  Best-practices 96 there is console errors that are artefacts of this sandbox: the Cast SDK host (gstatic) is blocked, and
  telemetry POSTs get 403 because the API's CSRF origin is `:3000` while this production build was served on `:3100`.
- Mobile LCP (2.6–3.4 s) and TBT (210–800 ms) do **not** meet a "< 2.5 s LCP / < 200 ms TBT" target under simulated mobile throttling. Desktop does.
