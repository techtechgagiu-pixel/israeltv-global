# License register

The authoritative, editable register lives in the database (Admin → Licenses, audited). This file is a snapshot of
the seed state on **2026‑12‑07**. **No licence agreement has been signed.** All records are in status `researching`.

| Channel(s) | Rights holder | Scope we need | Status | Next step |
|---|---|---|---|---|
| i24NEWS EN / FR / HE | i24NEWS | Embedding of the official YouTube live player (no direct HLS redistribution) | researching | Confirm embedding is permitted for commercial aggregators; ask about direct stream partnership |
| Knesset Channel 99 | Knesset / channel operator | Official YouTube embed | researching | Verify channel ID and terms of use |
| Kan 11, Kan 23, Makan 33, Kan radio (Bet, Gimel, 88, Reka) | KAN | Live streaming in Romania / EU | researching | Contact KAN international distribution; compare with Screen iL referral model |
| Keshet 12 | Keshet Media Group | Live streaming in Romania / EU | researching | Contact Keshet International |
| Reshet 13 | Reshet 13 | Live streaming abroad | researching | Verify current abroad availability |
| Channel 14 | Channel 14 | Official embed | researching | Confirm official YouTube channel ID |
| Channel 9 | Channel 9 | Live streaming in EU | researching | Contact; check existing EU distribution |
| Sport 5, Sport 5+ | Sport 5 (RGE) | Sports streaming in Romania | researching | Commercial; expect territorial exclusivity issues |
| ONE | ONE | Sports streaming | researching | Commercial |
| HOT, yes | Operators | Platform partnership | researching | Low priority |
| Hop!, Nickelodeon Israel | Hop! / Paramount licensee | Kids channels | researching | Not in V1 |
| Music 24 | To be confirmed | — | researching | Identify owner |
| Galei Tzahal, Galgalatz | Galei Tzahal (IDF) | Radio streaming | researching | Ask for official URL and redistribution consent |

## Assets

| Asset | Status |
|---|---|
| Channel logos | **Not licensed.** The app shows generated monograms. Logos are trademarks of their owners |
| Demo streams | Open test assets published by the Shaka Player project; Sintel and Tears of Steel are Blender films under CC‑BY |
| EPG data | Only the generated demo guide for demo channels. No third‑party EPG is imported |
| Fonts / icons | System fonts; Lucide icons (ISC licence) |

## Process

Each record holds holder, scope, territories, validity dates, catch‑up and MultiView permissions, concurrent stream
limit and a document reference. A source can only be enabled with an authorized rights status, and every change is in
the audit log.
