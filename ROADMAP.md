# Roadmap

## Before a closed beta (needs owner decisions marked ★)

- [ ] ★ Verify i24NEWS HE and Knesset 99 channel IDs on the broadcasters' own sites, then enable them in admin
- [ ] Test every YouTube embed on real devices (desktop, iOS Safari, Android, a Smart TV browser)
- [ ] ★ Choose an email provider and set `SMTP_URL` (verification and password reset depend on it)
- [ ] ★ Create a Stripe **test** account, set test keys, run checkout → webhook → subscription → portal → cancel end to end
- [ ] ★ Legal review: terms, privacy policy, cookie notice, embedding terms of each broadcaster
- [ ] ★ Hosting choice (EU VM + managed PostgreSQL) and domain; Cloudflare with origin locked to Cloudflare IPs
- [ ] Apple sign‑in (needs an Apple developer account ★)
- [ ] Reduce mobile JavaScript (home TBT 790 ms, target < 200 ms) and re‑measure
- [ ] Backups and restore drill for PostgreSQL

## Beta (Romania)

- [ ] 50 households, feedback loop in the app (support page → tickets)
- [ ] Measure real video start time, rebuffering and errors per device from playback telemetry
- [ ] Verify alert delivery to `ADMIN_ALERT_EMAIL` and `ALERT_WEBHOOK_URL` (wired, untested against real endpoints)
- [ ] Integration tests for `handleStripeEvent` with recorded Stripe test events
- [ ] Smart TV: test TV Mode on Tizen/webOS browsers and Android TV; consider a TWA wrapper for Android TV

## Content and partnerships

- [ ] Outreach to KAN, Keshet, Reshet, i24NEWS (see LICENSE_REGISTER.md)
- [ ] Referral agreement with a licensed diaspora service for channels we cannot license
- [ ] Licensed logos (then S3 uploads: variables already reserved)
- [ ] Licensed EPG feed for real channels (XMLTV import is ready)

## Product

- [ ] Catch‑up / start‑over where licences allow (`allowsCatchup` already in the license model)
- [ ] Push notifications for reminders (Web Push)
- [ ] EU expansion: per‑country pricing and VAT (OSS), more locales if needed
- [ ] Native wrappers (iOS/Android) only if PWA limits block key features
