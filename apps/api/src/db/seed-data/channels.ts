/**
 * Channel catalogue seeded from the Phase 1 research (see docs/CHANNEL_SOURCES.md).
 *
 * RULES
 * - Only sources with rights status `public_authorized` or `official_embed` are enabled.
 * - No stream URL is invented. Broadcaster-owned HLS/DASH endpoints are NOT listed:
 *   none could be verified as authorized for redistribution (and the build environment
 *   cannot reach Israeli broadcaster hosts). Those channels carry only metadata and their
 *   official website, so viewers can watch at the source.
 * - YouTube channel IDs come from public references (Wikidata / YouTube pages) found
 *   during research; they are embedded with the official YouTube player only.
 * - Logos: no broadcaster logo is licensed → the UI renders a generated monogram.
 */
import type { ChannelInput, SourceInput } from '@israeltv/shared';

type SeedSource = Omit<SourceInput, 'channelId'>;
type Defaulted = 'country' | 'isFeatured' | 'sortOrder' | 'isActive' | 'minPlan' | 'allowMultiview' | 'parentalRating';
export interface SeedChannel extends Omit<ChannelInput, 'names' | 'description' | Defaulted>, Partial<Pick<ChannelInput, Defaulted>> {
  names?: Record<string, string>;
  description?: Record<string, string>;
  sources: SeedSource[];
  license?: { holder: string; scope: string; status: 'researching' | 'negotiating' | 'active' | 'expired' | 'rejected'; territories?: string[]; notes?: string };
}

const NO_LOGO = 'No logo licence obtained – generated monogram shown. Request brand-usage permission from the broadcaster.';
/** `enabled` is false when the channel ID has only one public reference: an editor must verify it in admin first. */
const yt = (channelId: string, label: string, notes: string, enabled = true): SeedSource => ({
  label, type: 'youtube', url: `https://www.youtube.com/embed/live_stream?channel=${channelId}`, priority: 10,
  rightsStatus: 'official_embed', drm: 'none', allowedRegions: [], blockedRegions: [], requiresAuth: false, isEnabled: enabled, monitor: false, notes,
});
const ytNote = 'Official YouTube channel of the broadcaster, embedded with the official YouTube player (YouTube ToS embed). Embedding can be disabled per video by the channel owner; the player then offers "Watch on YouTube". The embed only plays while the channel is live. Channel ID from public reference – re-verify in admin before launch.';

const demo = (o: Partial<SeedSource> & Pick<SeedSource, 'label' | 'type' | 'url'>): SeedSource => ({
  priority: 10, rightsStatus: 'public_authorized', drm: 'none', allowedRegions: [], blockedRegions: [], requiresAuth: false, isEnabled: true, monitor: true,
  notes: 'Public test asset published by the Shaka Player project (Google) for player testing. Used for QA/demo only.', ...o,
});

export const SEED_CHANNELS: SeedChannel[] = [
  // ---------------- Authorized demo streams (verified reachable during build) ----------------
  {
    slug: 'demo-live', name: 'Demo Live (Shaka test stream)', category: 'demo', languages: ['und'], country: 'XX', sortOrder: 900, isFeatured: true,
    names: { he: 'שידור הדגמה חי', ro: 'Demo Live (flux de test)', ru: 'Демо-эфир', fr: 'Démo en direct', ar: 'بث تجريبي مباشر' },
    description: { en: 'A continuously running live HLS test stream published by the Shaka Player project. Used to demonstrate live playback, latency monitoring and quality switching.' },
    officialWebsite: 'https://shaka-player-demo.appspot.com/', logoLicense: 'n/a', minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    sources: [demo({ label: 'Shaka live HLS (multi-codec)', type: 'hls', url: 'https://storage.googleapis.com/shaka-live-assets/player-source.m3u8' })],
  },
  {
    slug: 'demo-multiaudio', name: 'Demo: Multi-audio & failover', category: 'demo', languages: ['en', 'de', 'it', 'fr'], country: 'XX', sortOrder: 901, isFeatured: true,
    names: { he: 'הדגמה: ריבוי שפות', ro: 'Demo: audio multiplu' },
    description: { en: 'Shaka "Angel One" asset with several audio languages and subtitles. Has two authorized sources (HLS primary, DASH backup) to demonstrate automatic failover.' },
    officialWebsite: 'https://github.com/shaka-project/shaka-player', minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    sources: [
      demo({ label: 'Angel One HLS', type: 'hls', url: 'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8', priority: 10 }),
      demo({ label: 'Angel One DASH (backup)', type: 'dash', url: 'https://storage.googleapis.com/shaka-demo-assets/angel-one/dash.mpd', priority: 20 }),
    ],
  },
  {
    slug: 'demo-sintel', name: 'Demo: Sintel (open movie)', category: 'demo', languages: ['en'], country: 'XX', sortOrder: 902,
    description: { en: 'Sintel © Blender Foundation, licensed CC BY 3.0 (durian.blender.org). DASH delivery.' },
    officialWebsite: 'https://durian.blender.org/', minPlan: 'free', allowMultiview: true, parentalRating: 12, isActive: true, isFeatured: false,
    sources: [demo({ label: 'Sintel DASH', type: 'dash', url: 'https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/dash.mpd', notes: 'Sintel – Blender Foundation, CC BY 3.0. Hosted by the Shaka Player project.' })],
  },
  {
    slug: 'demo-tears-of-steel', name: 'Demo: Tears of Steel (subtitles)', category: 'demo', languages: ['en'], country: 'XX', sortOrder: 903,
    description: { en: 'Tears of Steel © Blender Foundation, CC BY 3.0 (mango.blender.org). DASH with TTML subtitles.' },
    officialWebsite: 'https://mango.blender.org/', minPlan: 'premium', allowMultiview: true, parentalRating: 12, isActive: true, isFeatured: false,
    sources: [demo({ label: 'Tears of Steel DASH + TTML', type: 'dash', url: 'https://storage.googleapis.com/shaka-demo-assets/tos-ttml/dash.mpd', notes: 'Tears of Steel – Blender Foundation, CC BY 3.0. Hosted by the Shaka Player project. Set to Premium to demonstrate plan gating.' })],
  },
  {
    slug: 'demo-dark-truths', name: 'Demo: HLS adaptive bitrate', category: 'demo', languages: ['en'], country: 'XX', sortOrder: 904,
    description: { en: 'Shaka demo HLS asset used to exercise adaptive bitrate and manual quality selection.' },
    officialWebsite: 'https://github.com/shaka-project/shaka-player', minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true, isFeatured: false,
    sources: [demo({ label: 'HLS ABR ladder', type: 'hls', url: 'https://storage.googleapis.com/shaka-demo-assets/bbb-dark-truths-hls/hls.m3u8' })],
  },

  // ---------------- News: official YouTube embeds ----------------
  {
    slug: 'i24news-en', name: 'i24NEWS English', category: 'news', languages: ['en'], sortOrder: 20, isFeatured: true,
    names: { he: 'i24NEWS אנגלית', ru: 'i24NEWS на английском', ar: 'i24NEWS بالإنجليزية' },
    description: { en: 'Israeli international news channel (English service).', he: 'ערוץ חדשות בינלאומי ישראלי (שירות באנגלית).' },
    officialWebsite: 'https://www.i24news.tv/en', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Live on i24news.tv (EN/FR/HE/AR). YouTube channel @i24NEWS_EN, ID UCvHDpsWKADrDia0c99X37vg (Wikidata Q13612085 + vidIQ). Broadcaster site/HLS not reachable from build env.',
    sources: [yt('UCvHDpsWKADrDia0c99X37vg', 'Official YouTube live (@i24NEWS_EN)', ytNote)],
    license: { holder: 'i24NEWS', scope: 'Embedding of official YouTube live player only. Direct HLS redistribution requires agreement.', status: 'researching' },
  },
  {
    slug: 'i24news-fr', name: 'i24NEWS Français', category: 'news', languages: ['fr'], sortOrder: 21, isFeatured: true,
    description: { fr: 'Chaîne d\'information internationale israélienne (service français).', en: 'Israeli international news (French service).' },
    officialWebsite: 'https://www.i24news.tv/fr', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'YouTube @i24NEWS_FR, ID UCgPYsPyGhhQJQ9zOUQDWDMA (YouTube channel page + Wikidata).',
    sources: [yt('UCgPYsPyGhhQJQ9zOUQDWDMA', 'Official YouTube live (@i24NEWS_FR)', ytNote)],
    license: { holder: 'i24NEWS', scope: 'Official YouTube embed only.', status: 'researching' },
  },
  {
    slug: 'i24news-he', name: 'i24NEWS עברית', category: 'news', languages: ['he'], sortOrder: 5, isFeatured: true,
    names: { en: 'i24NEWS Hebrew', ro: 'i24NEWS Ebraică' },
    description: { he: 'ערוץ החדשות i24NEWS בעברית (הושק ביוני 2024).', en: 'i24NEWS Hebrew service (launched June 2024).' },
    officialWebsite: 'https://www.i24news.tv/he', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'YouTube Hebrew channel ID UCisowXt5wZkp2sR3rFh9lnQ (YouTube channel page). Single reference – verify.',
    sources: [yt('UCisowXt5wZkp2sR3rFh9lnQ', 'Official YouTube live (i24NEWS עברית)', ytNote, false)],
    license: { holder: 'i24NEWS', scope: 'Official YouTube embed only.', status: 'researching' },
  },
  {
    slug: 'knesset-99', name: 'ערוץ הכנסת 99', category: 'parliament', languages: ['he'], sortOrder: 30, isFeatured: false,
    names: { en: 'Knesset Channel 99', ro: 'Canalul Knesset 99', ru: 'Канал Кнессета 99', fr: 'Chaîne de la Knesset 99', ar: 'قناة الكنيست 99' },
    description: { en: 'Public channel broadcasting Knesset sessions and parliamentary programmes.', he: 'שידורי מליאת הכנסת וועדותיה.' },
    officialWebsite: 'https://main.knesset.gov.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Cable 99 / yes 99, also online. YouTube ID UCpjNXONNE-JUz7QACB1Cgcw per Wikidata Q279320 (single reference). Official knesset.gov.il live player not verified.',
    sources: [yt('UCpjNXONNE-JUz7QACB1Cgcw', 'Official YouTube (Knesset Channel)', ytNote, false)],
    license: { holder: 'Knesset / channel operator', scope: 'Official YouTube embed only.', status: 'researching' },
  },

  // ---------------- Main Israeli broadcasters: metadata only until rights obtained ----------------
  {
    slug: 'kan-11', name: 'כאן 11', category: 'general', languages: ['he'], sortOrder: 1, isFeatured: true,
    names: { en: 'KAN 11', ro: 'KAN 11', ru: 'Кан 11', fr: 'KAN 11', ar: 'كان 11' },
    description: { en: 'Main channel of the Israeli Public Broadcasting Corporation (KAN).', he: 'הערוץ המרכזי של תאגיד השידור הישראלי.' },
    officialWebsite: 'https://www.kan.org.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Secondary sources: live stream limited to Israeli IPs for rights reasons. Available abroad via licensed Screen iL (~$20/mo). KAN News YouTube @KAN11NEWS (ID UC_HwfTAcjBESKZRJq6BTCpg unverified – NOT enabled).',
    sources: [],
    license: { holder: 'Israeli Public Broadcasting Corporation (KAN)', scope: 'Live redistribution outside Israel', status: 'researching', territories: ['RO'], notes: 'Approach KAN business development; alternative: reseller agreement with licensed diaspora platform.' },
  },
  {
    slug: 'kan-educational-23', name: 'כאן חינוכית 23', category: 'education', languages: ['he'], sortOrder: 40,
    names: { en: 'KAN Educational 23' }, description: { en: 'Public educational and children\'s channel (KAN).' },
    officialWebsite: 'https://www.kan.org.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Operated by KAN. Abroad availability unconfirmed.', sources: [],
    license: { holder: 'KAN', scope: 'Live redistribution', status: 'researching' },
  },
  {
    slug: 'makan-33', name: 'مكان 33', category: 'general', languages: ['ar'], sortOrder: 41,
    names: { en: 'Makan 33', he: 'מכאן 33' }, description: { en: 'KAN\'s Arabic-language public channel.' },
    officialWebsite: 'https://www.makan.org.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Operated by KAN. Official site domain to be confirmed by rights holder.', sources: [],
    license: { holder: 'KAN', scope: 'Live redistribution', status: 'researching' },
  },
  {
    slug: 'keshet-12', name: 'קשת 12', category: 'general', languages: ['he'], sortOrder: 2, isFeatured: true,
    names: { en: 'Keshet 12', ru: 'Кешет 12' }, description: { en: 'Commercial channel operated by Keshet Media Group (mako / 12+).' },
    officialWebsite: 'https://www.mako.co.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Free 12+ tier reported Israel-only; paid 12+ international package exists (price unverified). Individual subscription with Keshet is the legal route for viewers.',
    sources: [], license: { holder: 'Keshet Media Group', scope: 'Live redistribution / reseller', status: 'researching' },
  },
  {
    slug: 'reshet-13', name: 'רשת 13', category: 'general', languages: ['he'], sortOrder: 3, isFeatured: true,
    names: { en: 'Reshet 13' }, description: { en: 'Commercial channel (Reshet / Channel 13).' },
    officialWebsite: 'https://13tv.co.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'One guide reports the live stream is available outside Israel – unverified (host unreachable from build env).',
    sources: [], license: { holder: 'Reshet 13', scope: 'Live redistribution', status: 'researching' },
  },
  {
    slug: 'channel-14', name: 'ערוץ 14', category: 'news', languages: ['he'], sortOrder: 4, isFeatured: true,
    names: { en: 'Channel 14 (Now 14)' }, description: { en: 'Israeli commercial news & current affairs channel.' },
    officialWebsite: 'https://www.now14.co.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Reuters Institute cites youtube.com/@now14 as official. Channel ID not confirmed → no embed enabled. Add in admin once ID verified.',
    sources: [], license: { holder: 'Channel 14', scope: 'Official YouTube embed / redistribution', status: 'researching' },
  },
  {
    slug: 'channel-9', name: '9 Канал', category: 'general', languages: ['ru'], sortOrder: 42,
    names: { en: 'Channel 9 Israel', he: 'ערוץ 9' }, description: { en: 'Israeli Russian-language channel (formerly Israel Plus).' },
    officialWebsite: 'https://www.9tv.co.il/', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Distributed in Germany via Vodafone GigaTV Russian package (netzwelt.de). Live stream availability unconfirmed.',
    sources: [], license: { holder: 'Channel 9', scope: 'Live redistribution', status: 'researching' },
  },

  // ---------------- Pay-TV: subscription / partnership required ----------------
  ...(['sport-5', 'sport-5-plus'] as const).map((slug, i): SeedChannel => ({
    slug, name: i === 0 ? 'ספורט 5' : 'ספורט 5+', category: 'sports', languages: ['he'], sortOrder: 60 + i,
    names: { en: i === 0 ? 'Sport 5' : 'Sport 5 Plus' }, description: { en: 'Israeli pay sports channel, carried by HOT and yes.' },
    officialWebsite: 'https://www.sport5.co.il/', logoLicense: NO_LOGO, minPlan: 'premium', allowMultiview: false, parentalRating: 0, isActive: true,
    researchNotes: 'Pay-TV channel; sports rights are territory-restricted. Requires commercial agreement with rights holder.',
    sources: [], license: { holder: 'Sport 5 (RGE group)', scope: 'Live sports redistribution', status: 'researching', notes: 'Sports-rights territories are usually Israel-only.' },
  })),
  {
    slug: 'one', name: 'ONE', category: 'sports', languages: ['he'], sortOrder: 62, names: { en: 'ONE' },
    description: { en: 'Israeli sports channel / portal (one.co.il).' }, officialWebsite: 'https://www.one.co.il/', logoLicense: NO_LOGO, minPlan: 'premium', allowMultiview: false, parentalRating: 0, isActive: true,
    researchNotes: 'Pay sports channel. Commercial agreement required.', sources: [], license: { holder: 'ONE', scope: 'Live sports redistribution', status: 'researching' },
  },
  {
    slug: 'hot', name: 'HOT', category: 'entertainment', languages: ['he'], sortOrder: 70, names: { en: 'HOT (operator)' },
    description: { en: 'Israeli cable operator. Its channels require an individual HOT subscription.' }, officialWebsite: 'https://www.hot.net.il/', logoLicense: NO_LOGO, minPlan: 'premium', allowMultiview: false, parentalRating: 0, isActive: true,
    researchNotes: 'Operator/platform, not a single channel. Service area Israel. Partnership required.', sources: [], license: { holder: 'HOT Telecommunication Systems', scope: 'Channel package distribution', status: 'researching' },
  },
  {
    slug: 'yes', name: 'yes', category: 'entertainment', languages: ['he'], sortOrder: 71, names: { en: 'yes (operator)' },
    description: { en: 'Israeli satellite/streaming operator. Its channels require an individual yes subscription.' }, officialWebsite: 'https://www.yes.co.il/', logoLicense: NO_LOGO, minPlan: 'premium', allowMultiview: false, parentalRating: 0, isActive: true,
    researchNotes: 'Operator/platform. Service area Israel. Partnership required.', sources: [], license: { holder: 'yes (DBS Satellite Services)', scope: 'Channel package distribution', status: 'researching' },
  },
  {
    slug: 'hop', name: 'הופ!', category: 'kids', languages: ['he'], sortOrder: 80, names: { en: 'Hop!' },
    description: { en: 'Israeli children\'s pay channel.' }, officialWebsite: 'https://www.hop.co.il/', logoLicense: NO_LOGO, minPlan: 'premium', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Pay channel. Commercial agreement required.', sources: [], license: { holder: 'Hop! Channel', scope: 'Live redistribution', status: 'researching' },
  },
  {
    slug: 'nickelodeon-israel', name: 'ניקלודיאון', category: 'kids', languages: ['he'], sortOrder: 81, names: { en: 'Nickelodeon Israel' },
    description: { en: 'Israeli feed of Nickelodeon (Paramount brand).' }, officialWebsite: null, logoLicense: NO_LOGO, minPlan: 'premium', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'International brand – rights held by Paramount/local licensee. Not obtainable by a startup in V1.', sources: [], license: { holder: 'Paramount / local licensee', scope: 'Live redistribution', status: 'researching' },
  },
  {
    slug: 'music-24', name: 'מוזיקה 24', category: 'music', languages: ['he'], sortOrder: 90, names: { en: 'Music 24' },
    description: { en: 'Israeli music channel (pages hosted on mako.co.il/music-24).' }, officialWebsite: 'https://www.mako.co.il/music-24', logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: true, parentalRating: 0, isActive: true,
    researchNotes: 'Ownership/streaming status unconfirmed.', sources: [], license: { holder: 'To be confirmed', scope: 'Live redistribution', status: 'researching' },
  },

  // ---------------- Radio (metadata only – official streams unverified) ----------------
  ...([
    ['kan-bet', 'כאן ב', 'KAN Bet (news radio)', 'https://www.kan.org.il/'],
    ['kan-gimel', 'כאן גימל', 'KAN Gimel (Israeli music)', 'https://www.kan.org.il/'],
    ['kan-88', 'כאן 88', 'KAN 88', 'https://www.kan.org.il/'],
    ['kan-reka', 'כאן רקע', 'KAN REKA (multilingual: Russian, Amharic, French…)', 'https://www.kan.org.il/'],
    ['galei-tzahal', 'גלי צה"ל', 'Galei Tzahal (Army Radio)', 'https://glz.co.il/'],
    ['galgalatz', 'גלגלצ', 'Galgalatz', 'https://glz.co.il/'],
  ] as const).map(([slug, he, en, site], i): SeedChannel => ({
    slug, name: he, names: { en }, category: 'radio', languages: slug === 'kan-reka' ? ['ru', 'fr', 'am', 'he'] : ['he'], sortOrder: 100 + i,
    description: { en: `${en}. Official web stream not verified from the build environment; listen on the official website.` },
    officialWebsite: site, logoLicense: NO_LOGO, minPlan: 'free', allowMultiview: false, parentalRating: 0, isActive: true,
    researchNotes: 'Aggregators (TuneIn, myTuner) list streams but those are not authoritative. Obtain official stream URL + redistribution consent from the broadcaster, then add as `audio` source.',
    sources: [], license: { holder: slug.startsWith('kan') ? 'KAN' : 'Galei Tzahal (IDF)', scope: 'Radio stream embedding/redistribution', status: 'researching' },
  })),
];
