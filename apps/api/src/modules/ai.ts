import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, gt, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { config } from '../config';
import { HttpError } from '../lib/errors';

/**
 * Optional AI module. Every endpoint has a deterministic fallback so the
 * product works with AI_PROVIDER=none (default).
 */
async function llm(system: string, user: string): Promise<string | null> {
  try {
    if (config.AI_PROVIDER === 'openrouter' && config.OPENROUTER_API_KEY) {
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', headers: { authorization: `Bearer ${config.OPENROUTER_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: config.OPENROUTER_MODEL, max_tokens: 400, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) return null;
      const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return j.choices?.[0]?.message?.content ?? null;
    }
    if (config.AI_PROVIDER === 'ollama') {
      const r = await fetch(`${config.OLLAMA_URL}/api/chat`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: config.OLLAMA_MODEL, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) return null;
      return ((await r.json()) as { message?: { content?: string } }).message?.content ?? null;
    }
  } catch { /* fall back */ }
  return null;
}

const KEYWORDS: Array<[RegExp, string]> = [
  [/news|חדשות|știri|stiri|новост|actualit|أخبار/i, 'news'], [/sport|ספורט|спорт|رياض/i, 'sports'],
  [/kid|child|ילדים|copii|дет|enfant|أطفال/i, 'kids'], [/music|מוזיקה|muzic|музык|musique|موسيق/i, 'music'],
  [/movie|film|סרט|кино|فيلم/i, 'movies'], [/radio|רדיו|радио|راديو/i, 'radio'], [/knesset|parliament|כנסת|parlament|парламент/i, 'parliament'],
];
const LANGS: Array<[RegExp, string]> = [[/english|אנגלית|engleză|англ|anglais/i, 'en'], [/french|français|צרפתית|франц/i, 'fr'], [/russian|русск|רוסית|rusă/i, 'ru'], [/arabic|عرب|ערבית|arabă/i, 'ar'], [/hebrew|עברית|ebraic|иврит/i, 'he']];

export function parseNaturalQuery(q: string): { category?: string; language?: string; text: string } {
  const category = KEYWORDS.find(([r]) => r.test(q))?.[1];
  const language = LANGS.find(([r]) => r.test(q))?.[1];
  return { ...(category ? { category } : {}), ...(language ? { language } : {}), text: q.trim() };
}

export default async function aiRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get('/v1/ai/status', { schema: { tags: ['ai'] } }, async () => ({ provider: config.AI_PROVIDER, enabled: config.AI_PROVIDER !== 'none' }));

  app.get('/v1/search', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } }, schema: { tags: ['ai'], querystring: z.object({ q: z.string().min(1).max(200) }) } }, async (req) => {
    const intent = parseNaturalQuery(req.query.q);
    const chans = await db.select().from(schema.channels).where(eq(schema.channels.isActive, true));
    const needle = req.query.q.toLowerCase();
    const channels = chans.filter((c) =>
      c.name.toLowerCase().includes(needle) || Object.values(c.names).some((n) => n.toLowerCase().includes(needle)) ||
      (intent.category && c.category === intent.category) || (intent.language && c.languages.includes(intent.language)),
    ).slice(0, 20).map((c) => ({ id: c.id, slug: c.slug, name: c.name, category: c.category }));
    const programmes = req.query.q.length >= 2 ? await db.select({ id: schema.programmes.id, title: schema.programmes.title, startsAt: schema.programmes.startsAt, endsAt: schema.programmes.endsAt, channelSlug: schema.channels.slug })
      .from(schema.programmes).innerJoin(schema.channels, eq(schema.channels.id, schema.programmes.channelId))
      .where(and(gt(schema.programmes.endsAt, new Date()), sql`${schema.programmes.title} ILIKE ${'%' + req.query.q.replace(/[%_\\]/g, '\\$&') + '%'}`)).limit(20) : [];
    return { intent, channels, programmes };
  });

  app.post('/v1/ai/assistant', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, schema: { tags: ['ai'], body: z.object({ message: z.string().min(1).max(1000), locale: z.string().max(5).default('en') }) } }, async (req) => {
    const system = 'You are the technical support assistant of IsraelTV Global, a legal streaming aggregator. Help with playback, browsers, devices, accounts. Never suggest VPNs, piracy or bypassing geo-restrictions or DRM. Answer briefly in the user\'s language.';
    const answer = await llm(system, `[locale=${req.body.locale}] ${req.body.message}`);
    if (answer) return { answer, source: config.AI_PROVIDER };
    return { answer: faq(req.body.message), source: 'faq' };
  });

  app.post('/v1/ai/translate', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { tags: ['ai'], body: z.object({ text: z.string().min(1).max(2000), target: z.enum(['he', 'en', 'ro', 'ru', 'fr', 'ar']) }) } }, async (req) => {
    const out = await llm(`Translate the TV programme description to ${req.body.target}. Output only the translation.`, req.body.text);
    if (!out) throw new HttpError(503, 'ai_disabled', 'translation requires AI_PROVIDER (optional feature)');
    return { text: out };
  });
}

function faq(msg: string): string {
  const m = msg.toLowerCase();
  if (/buffer|lag|slow|freez|תקוע|נתקע/.test(m)) return 'Playback stalls are usually network related. Lower the quality from the player settings (gear icon), close other streams (MultiView), and check your connection. The player retries automatically and switches to an alternative authorized source when one exists.';
  if (/not available|unavailable|licen|kan|keshet|reshet|channel 1[234]|רישיון|לא זמין/.test(m)) return 'Channels marked "License required" have no source we are authorized to play outside Israel yet. We only stream sources whose rights holder allows it; the transparency page (Sources & rights) lists each channel and its official website, where the broadcaster may offer its own viewing options.';
  if (/region|country|geo|abroad|חו"ל|אזור/.test(m)) return 'Some broadcasters only license their live stream inside Israel. When a channel shows "Region restricted", the rights holder does not allow playback in your country. We do not bypass these restrictions; the channel will appear as soon as a licensed source is available.';
  if (/password|login|סיסמה/.test(m)) return 'Use "Forgot password" on the sign-in page to receive a reset link. If you enabled two-factor authentication, have your authenticator app ready.';
  if (/cancel|subscription|מנוי|refund/.test(m)) return 'You can manage or cancel your subscription from Account → Billing. Cancellation takes effect at the end of the current period.';
  if (/tv|android tv|smart|cast|airplay|chromecast/.test(m)) return 'On Smart TVs open the site in the TV browser and enable TV Mode (arrow-key navigation). Chromecast/AirPlay are available from the player controls on supported browsers.';
  return 'I can help with playback, devices, accounts and subscriptions. Please describe the problem (device, browser, channel) and what you see on screen.';
}
