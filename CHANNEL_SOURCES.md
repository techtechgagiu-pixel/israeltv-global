# Channel sources

Status of every channel in the seed catalogue as of **2026‑12‑07**. "Verified" means checked from this project's build
environment, which **cannot reach Israeli broadcaster websites or YouTube** (network policy). Anything not verified
there is marked as such. No stream URL in this repository was invented or taken from IPTV lists.

## Classification

| Rights status | Meaning | Playable |
|---|---|---|
| `public_authorized` | The rights holder publishes the stream for public use (or it is open test content) | Yes |
| `official_embed` | The broadcaster's own player/channel embedded with the platform's official embed (e.g. YouTube) | Yes |
| `partnership_required` | Needs a commercial agreement | No |
| `subscription_required` | Viewer needs their own subscription with the broadcaster | No |
| `region_unavailable` | Rights holder restricts the stream to Israel | No |
| `unconfirmed` | Not researched enough | No |

## Playable today

| Channel | Source | Rights | Verification |
|---|---|---|---|
| Demo Live | `storage.googleapis.com/shaka-live-assets/player-source.m3u8` (Shaka Player test live stream) | public_authorized (open test asset) | Plays in Chromium (E2E); health monitor online |
| Demo: Multi‑audio & failover | Shaka demo "Angel One" HLS + DASH backup | public_authorized | Plays (E2E); 2 sources for failover |
| Demo: Sintel | Shaka demo DASH (Blender open movie, CC‑BY) | public_authorized | Plays (E2E) |
| Demo: Tears of Steel | Shaka demo DASH with TTML subtitles (CC‑BY), Premium plan | public_authorized | Plan gate verified (E2E) |
| Demo: HLS adaptive bitrate | Shaka demo HLS | public_authorized | Health monitor online |
| i24NEWS English | YouTube live embed, channel `UCvHDpsWKADrDia0c99X37vg` | official_embed | Channel ID from 2 independent references (Wikidata Q13612085, vidIQ). **Playback not verified** (YouTube unreachable from build env) |
| i24NEWS Français | YouTube live embed, channel `UCgPYsPyGhhQJQ9zOUQDWDMA` | official_embed | 2 references (YouTube page, Wikidata). **Playback not verified** |

YouTube embeds only play while the channel is live and embedding is allowed by the channel owner; otherwise the player
shows "Watch on YouTube".

## Configured but disabled until verified

| Channel | Candidate | Why disabled |
|---|---|---|
| i24NEWS עברית | YouTube channel `UCisowXt5wZkp2sR3rFh9lnQ` | Single reference for the channel ID |
| Knesset Channel 99 | YouTube channel `UCpjNXONNE-JUz7QACB1Cgcw` | Single reference (Wikidata Q279320); official knesset.gov.il player not checked |

An editor can enable them in Admin → Channels after confirming the ID on the broadcaster's own website.

## Not available (metadata only)

| Channel | Rights holder | Finding (secondary sources) | Legal route |
|---|---|---|---|
| Kan 11 | KAN (Israeli Public Broadcasting Corporation) | Live stream reported limited to Israeli IPs; available abroad via the licensed service Screen iL (~US$20/month) | Licence from KAN or referral to Screen iL |
| Kan Educational 23, Makan 33 | KAN | Abroad availability unconfirmed | Licence from KAN |
| Keshet 12 | Keshet Media Group | Free 12+ reported Israel‑only; paid international 12+ package exists (price unverified) | Partnership, or viewers subscribe directly |
| Reshet 13 | Reshet 13 | One guide says the live stream works abroad: **unverified** | Verify; then official embed or partnership |
| Channel 14 | Channel 14 | Reuters Institute cites youtube.com/@now14 as official; channel ID not confirmed | Confirm ID, then official embed |
| Channel 9 | Channel 9 | Distributed in Germany in a Vodafone GigaTV package | Partnership |
| Sport 5, Sport 5+, ONE | Sport 5 / RGE, ONE | Pay channels, sports rights are territorial | Commercial agreement |
| HOT, yes | Operators | Platforms, service area Israel | Partnership |
| Hop!, Nickelodeon Israel | Hop! / Paramount licensee | Pay channels / international brand | Commercial agreement (unlikely in V1) |
| Music 24 | To be confirmed | Ownership and streaming status unconfirmed | Research |
| Kan Bet, Kan Gimel, Kan 88, Kan Reka | KAN | Aggregators (TuneIn, myTuner) list streams, but they are not authoritative | Official URL + written redistribution consent |
| Galei Tzahal, Galgalatz | Galei Tzahal (IDF) | As above | As above |

## Adding a source

1. Find the stream or embed on the rights holder's own website or official channel.
2. Record the evidence (URL, date, terms) in the source notes and in the license register.
3. Choose the rights status honestly; only `public_authorized` and `official_embed` can be enabled.
4. Set region allow/block lists exactly as the rights holder declares them.
5. Run "Check now" in Admin → Health and confirm playback on a real device in an allowed region.
