# Business plan (draft)

Every number below is tagged **[Confirmed]** (with its source) or **[Estimate]** (an assumption to be tested). Nothing
marked as an estimate should be quoted as fact.

## 1. Problem and offer

Israelis and Hebrew/Russian/Arabic speakers of Israeli origin in Romania (later the EU) want Israeli TV: news, prime
time, sport, kids. Today they use pirate IPTV, VPNs to reach Israel‑only streams, or a few licensed services.

IsraelTV Global offers one legal place to watch what rights holders allow abroad, with a Hebrew‑first, RTL‑correct UI,
an Israel/Romania dual‑clock TV guide, MultiView and family profiles, and clear labelling of what is not licensed.

## 2. Market

| Fact | Tag |
|---|---|
| The World Jewish Congress estimates about **8,900 Jews in Romania** (2023) | [Confirmed: WJC community page; note this counts Jews, not Israelis] |
| No official count of **Israeli citizens resident in Romania** was found | [Confirmed: absence of data in our research] |
| Kan's live stream is reported to be restricted to Israel | [Confirmed by secondary sources only; not testable from our build environment] |
| Licensed diaspora services exist: **Screen iL** (~US$20/month), **IZZY** and **IsraelPlus** (on NeoTV+) | [Confirmed: public product pages / reviews at research time; prices change] |
| Addressable users in Romania in year 1: 2,000–6,000 households (Israelis, dual citizens, Israeli‑Russian speakers, business travellers, students) | [Estimate] |
| EU‑wide addressable households (France, Germany, UK‑adjacent, Cyprus, Greece, Hungary) | [Estimate: to be sized per country] |

## 3. Competition

| Competitor | What they have | Our angle |
|---|---|---|
| Screen iL | Licensed major Israeli channels abroad | Partner/referral rather than compete head‑on while we lack licences |
| IZZY, IsraelPlus (NeoTV+) | Israeli content packages for the diaspora | Better UX, Romanian/EU localisation, MultiView, price |
| Pirate IPTV / VPN | Everything, cheap, illegal, unreliable | Legal, reliable, supported; we never offer circumvention |
| Broadcasters' own apps | Free inside Israel, mostly geo‑blocked | Aggregation of whatever is allowed abroad |

## 4. Product and pricing (as configured in the seed)

| Plan | Price | Includes | Tag |
|---|---|---|---|
| Free | €0 | All authorized public channels, guide, local favourites | [Confirmed: product config] |
| Premium | €4.99/mo, €49.90/yr · 24.99/249.90 RON · ₪19.90/₪199 | Sync, MultiView 4, reminders, premium channels **only when licensed**, 7‑day trial | [Confirmed: product config] |
| Family | €8.99/mo, €89.90/yr · 44.99/449.90 RON · ₪34.90/₪349 | Premium + 5 profiles, parental control | [Confirmed: product config] |

Price points themselves are **[Estimate]**: untested willingness to pay. Premium today mostly sells convenience,
because premium channels require licences we do not have yet.

## 5. Revenue model

1. **Subscriptions** (above). Year‑1 paying conversion of active users: 3–8% **[Estimate]**.
2. **Referral / affiliate** to licensed services (e.g. Screen iL) for channels we cannot license **[Estimate: needs an agreement]**.
3. **Licensed premium channels** with revenue share to rights holders **[Estimate: depends on negotiations]**.
4. No advertising of our own in V1 (privacy, and channels already carry ads).

## 6. Unit economics (per paying Premium subscriber, monthly)

| Item | Value | Tag |
|---|---|---|
| Price incl. VAT | €4.99 | [Confirmed: config] |
| VAT (Romania standard rate 21% since 1 Aug 2025; EU OSS rates apply per country) | ≈ €0.87 | [Confirmed rate, verify with accountant] |
| Card processing (Stripe EEA standard cards, published rate 1.5% + €0.25) | ≈ €0.32 | [Confirmed published rate; verify current pricing] |
| Infrastructure per user (video served by rights holders' CDNs; we serve API/HTML only) | < €0.05 | [Estimate from architecture; not load‑tested at scale] |
| Content cost / revenue share | €0 today; 30–60% of revenue for licensed premium channels | [Estimate] |
| Contribution before content | ≈ €3.75 | [Estimate] |

## 7. Costs (first 12 months)

| Item | Monthly | Tag |
|---|---|---|
| VM (4 vCPU / 8 GB, EU) + managed PostgreSQL + backups | €60–150 | [Estimate] |
| Cloudflare (Pro) | ~€25 | [Estimate] |
| Email provider, monitoring, domain | €20–50 | [Estimate] |
| Legal (licensing counsel, privacy policy, terms) | €3,000–8,000 one‑off | [Estimate] |
| Company setup / accounting in Romania | €100–300 | [Estimate] |

## 8. Go‑to‑market (Romania first)

- Israeli community channels in Bucharest/Cluj/Timișoara: Chabad centres, Israeli business association, embassy
  community events, Facebook/Telegram groups **[Estimate: reach unknown]**.
- Content hooks that are legal today: i24NEWS live, Knesset channel (once verified), demo of the experience.
- Partnerships: Israeli companies with Romanian offices (relocation benefit), Israeli schools/students.

## 9. Licensing strategy

1. Official embeds first (zero cost, rights holder keeps control).
2. Approach KAN, Keshet, Reshet and i24NEWS with a narrow request: live streaming to verified subscribers in Romania,
   geo‑restricted, no recording, using the broadcaster's own CDN and DRM.
3. Explore referral agreements with existing licensed diaspora services.
4. Track everything in the license register; never enable a channel without a recorded basis.

## 10. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| No broadcaster licences | Product limited to embeds and news | Referral model; position as "legal guide + embeds" |
| Embed availability changes (YouTube) | Channels disappear | Health monitor, transparent status, failover |
| Small market in Romania | Slow revenue | Expand to EU early; low fixed costs |
| Legal exposure | Severe | Rights model enforced in code; legal review before launch |

## 11. Milestones

| Milestone | Target | Tag |
|---|---|---|
| MVP feature‑complete (this repository) | Done 2026‑12‑07 | [Confirmed] |
| Verified embeds + legal review + email + Stripe test flow | +1 month | [Estimate] |
| Closed beta (50 households in Bucharest) | +2 months | [Estimate] |
| First broadcaster agreement | +6–9 months | [Estimate] |
