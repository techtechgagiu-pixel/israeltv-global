import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { CATEGORIES, decideSourceAccess, orderSourcesForFailover, planAllows, playbackEventInput, type PlanCode } from '@israeltv/shared';
import { db, schema } from '../db/client';
import { viewerCountry } from '../lib/geo';
import { cached } from '../lib/redis';
import { notFound } from '../lib/errors';
import { userPlan } from './plan';
import { activeProfile } from '../plugins/auth';
import { randomToken } from '../lib/crypto';

type Channel = typeof schema.channels.$inferSelect;
type Source = typeof schema.channelSources.$inferSelect;

export function publicSource(s: Source) {
  return { id: s.id, label: s.label, type: s.type, url: s.url, priority: s.priority, drm: s.drm, health: s.healthStatus, rightsStatus: s.rightsStatus };
}

/** Computes viewer-facing availability for a channel. Never leaks URLs of sources the viewer may not play. */
export function channelAvailability(ch: Channel, sources: Source[], ctx: { country: string | null; authenticated: boolean; plan: PlanCode }) {
  const reasons = new Set<string>();
  const playable: Source[] = [];
  for (const s of sources) {
    const d = decideSourceAccess(s, ctx);
    if (d.allowed) playable.push(s); else reasons.add(d.reason);
  }
  const planOk = planAllows(ctx.plan, ch.minPlan);
  if (!planOk) reasons.add('plan_required');
  const ordered = planOk ? orderSourcesForFailover(playable.map((s) => ({ ...s, health: s.healthStatus }))) : [];
  const status = ordered.length ? 'playable' : sources.length === 0 ? 'license_required' : [...reasons].includes('plan_required') && !reasons.has('not_licensed') && !reasons.has('region_restricted') ? 'plan_required' : [...reasons][0] ?? 'unavailable';
  const bestHealth = ordered[0]?.healthStatus ?? sources.map((s) => s.healthStatus).sort()[0] ?? 'unknown';
  return { status, reasons: [...reasons], sources: ordered.map(publicSource), health: bestHealth };
}

function channelCard(ch: Channel) {
  return {
    id: ch.id, slug: ch.slug, name: ch.name, names: ch.names, description: ch.description, category: ch.category, languages: ch.languages,
    logoUrl: ch.logoUrl, officialWebsite: ch.officialWebsite, isFeatured: ch.isFeatured, minPlan: ch.minPlan,
    allowMultiview: ch.allowMultiview, parentalRating: ch.parentalRating, sortOrder: ch.sortOrder,
  };
}

async function nowNext(channelIds: string[]) {
  if (!channelIds.length) return new Map<string, { now?: unknown; next?: unknown }>();
  const now = new Date();
  const rows = await db.select().from(schema.programmes)
    .where(and(inArray(schema.programmes.channelId, channelIds), gt(schema.programmes.endsAt, now), lt(schema.programmes.startsAt, new Date(now.getTime() + 12 * 3600_000))))
    .orderBy(asc(schema.programmes.startsAt));
  const map = new Map<string, { now?: typeof rows[number]; next?: typeof rows[number] }>();
  for (const r of rows) {
    const e = map.get(r.channelId) ?? {};
    if (r.startsAt <= now && !e.now) e.now = r;
    else if (r.startsAt > now && !e.next) e.next = r;
    map.set(r.channelId, e);
  }
  return map;
}

async function viewerCtx(req: FastifyRequest) {
  return { country: viewerCountry(req), authenticated: !!req.user, plan: await userPlan(req.user?.id) };
}

async function listChannels(req: FastifyRequest) {
  const ctx = await viewerCtx(req);
  return cached(`channels:${ctx.country}:${ctx.authenticated ? 1 : 0}:${ctx.plan}`, 20, async () => {
    const chans = await db.select().from(schema.channels).where(eq(schema.channels.isActive, true)).orderBy(asc(schema.channels.sortOrder), asc(schema.channels.name));
    const srcs = await db.select().from(schema.channelSources);
    const byCh = new Map<string, Source[]>();
    for (const s of srcs) byCh.set(s.channelId, [...(byCh.get(s.channelId) ?? []), s]);
    const nn = await nowNext(chans.map((c) => c.id));
    return chans.map((c) => {
      const av = channelAvailability(c, byCh.get(c.id) ?? [], ctx);
      return { ...channelCard(c), availability: { status: av.status, reasons: av.reasons, health: av.health, sourceCount: av.sources.length }, epg: nn.get(c.id) ?? {} };
    });
  });
}

export default async function catalogRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get('/v1/channels', { schema: { tags: ['catalog'], querystring: z.object({ category: z.enum(CATEGORIES).optional() }) } }, async (req, reply) => {
    reply.header('cache-control', 'private, max-age=15');
    const all = await listChannels(req);
    return req.query.category ? all.filter((c) => c.category === req.query.category) : all;
  });

  app.get('/v1/channels/:slug', { schema: { tags: ['catalog'], params: z.object({ slug: z.string().max(64) }) } }, async (req) => {
    const [ch] = await db.select().from(schema.channels).where(and(eq(schema.channels.slug, req.params.slug), eq(schema.channels.isActive, true)));
    if (!ch) throw notFound('channel');
    const sources = await db.select().from(schema.channelSources).where(eq(schema.channelSources.channelId, ch.id));
    const av = channelAvailability(ch, sources, await viewerCtx(req));
    const nn = await nowNext([ch.id]);
    return { ...channelCard(ch), availability: av, epg: nn.get(ch.id) ?? {} };
  });

  app.get('/v1/home', { schema: { tags: ['catalog'] } }, async (req) => {
    const all = await listChannels(req);
    const mostWatched = await cached('home:most-watched', 300, async () => {
      const rows = await db.select({ channelId: schema.playbackEvents.channelId, n: sql<number>`count(*)::int` })
        .from(schema.playbackEvents)
        .where(and(eq(schema.playbackEvents.event, 'start'), gte(schema.playbackEvents.createdAt, new Date(Date.now() - 7 * 86400_000))))
        .groupBy(schema.playbackEvents.channelId).orderBy(desc(sql`count(*)`)).limit(12);
      return rows.map((r) => r.channelId);
    });
    const byId = new Map(all.map((c) => [c.id, c]));
    const cat = (c: string) => all.filter((x) => x.category === c);
    return {
      liveNow: all.filter((c) => c.availability.status === 'playable'),
      featured: all.filter((c) => c.isFeatured),
      mostWatched: mostWatched.map((id) => byId.get(id)).filter(Boolean),
      rows: {
        news: cat('news'), sports: cat('sports'), entertainment: [...cat('entertainment'), ...cat('general')], movies: cat('movies'),
        kids: cat('kids'), music: cat('music'), radio: cat('radio'), international: all.filter((c) => c.languages.some((l) => l !== 'he')),
        parliament: cat('parliament'), education: cat('education'), demo: cat('demo'),
      },
    };
  });

  // ---- EPG ----
  app.get('/v1/epg', {
    schema: { tags: ['epg'], querystring: z.object({ from: z.string().datetime().optional(), to: z.string().datetime().optional(), channel: z.string().max(64).optional() }) },
  }, async (req, reply) => {
    const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 2 * 3600_000);
    const to = req.query.to ? new Date(req.query.to) : new Date(from.getTime() + 8 * 3600_000);
    if (to.getTime() - from.getTime() > 8 * 86400_000) throw Object.assign(new Error('range too large'), { statusCode: 400 });
    reply.header('cache-control', 'public, max-age=60');
    const key = `epg:${req.query.channel ?? '*'}:${Math.floor(from.getTime() / 60000)}:${Math.floor(to.getTime() / 60000)}`;
    return cached(key, 60, async () => {
      const conds = [lt(schema.programmes.startsAt, to), gt(schema.programmes.endsAt, from)];
      if (req.query.channel) {
        const [ch] = await db.select({ id: schema.channels.id }).from(schema.channels).where(eq(schema.channels.slug, req.query.channel));
        if (!ch) return [];
        conds.push(eq(schema.programmes.channelId, ch.id));
      }
      return db.select().from(schema.programmes).where(and(...conds)).orderBy(asc(schema.programmes.startsAt)).limit(5000);
    });
  });

  app.get('/v1/epg/search', { schema: { tags: ['epg'], querystring: z.object({ q: z.string().min(2).max(100) }) } }, async (req) => {
    const q = req.query.q.trim();
    return db.select({ p: schema.programmes, channelSlug: schema.channels.slug, channelName: schema.channels.name })
      .from(schema.programmes).innerJoin(schema.channels, eq(schema.channels.id, schema.programmes.channelId))
      .where(and(gt(schema.programmes.endsAt, new Date()), sql`(${schema.programmes.title} ILIKE ${'%' + q.replace(/[%_\\]/g, '\\$&') + '%'} OR to_tsvector('simple', ${schema.programmes.title} || ' ' || coalesce(${schema.programmes.description}, '')) @@ plainto_tsquery('simple', ${q}))`))
      .orderBy(asc(schema.programmes.startsAt)).limit(50);
  });

  // ---- Playback telemetry (anonymous allowed, rate limited, no PII beyond country) ----
  app.post('/v1/playback/events', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } }, schema: { tags: ['playback'], body: playbackEventInput } }, async (req, reply) => {
    const b = req.body;
    let sessionKey = req.cookies.itv_pb;
    if (!sessionKey) { sessionKey = randomToken(12); reply.setCookie('itv_pb', sessionKey, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 86400 }); }
    await db.insert(schema.playbackEvents).values({ ...b, sourceId: b.sourceId ?? null, userId: req.user?.id ?? null, sessionKey, country: viewerCountry(req) });
    if (req.user && (b.event === 'start' || b.event === 'heartbeat' || b.event === 'stop')) {
      const p = await activeProfile(req).catch(() => null);
      if (p) {
        await db.insert(schema.watchHistory).values({ profileId: p.id, channelId: b.channelId, totalSeconds: b.watchedSeconds ?? 0 })
          .onConflictDoUpdate({ target: [schema.watchHistory.profileId, schema.watchHistory.channelId], set: { lastWatchedAt: new Date(), totalSeconds: sql`${schema.watchHistory.totalSeconds} + ${b.watchedSeconds ?? 0}` } });
      }
    }
    return reply.code(202).send({ ok: true });
  });

  app.get('/v1/notifications', { schema: { tags: ['catalog'] } }, async (req) => {
    const plan = await userPlan(req.user?.id);
    const audiences = ['all', ...(plan !== 'free' ? ['premium'] : []), ...(req.user && req.user.role !== 'user' ? ['staff'] : [])];
    return db.select({ id: schema.notifications.id, title: schema.notifications.title, body: schema.notifications.body, level: schema.notifications.level, createdAt: schema.notifications.createdAt })
      .from(schema.notifications).where(and(eq(schema.notifications.isPublished, true), inArray(schema.notifications.audience, audiences)))
      .orderBy(desc(schema.notifications.createdAt)).limit(10);
  });

  app.get('/v1/flags', { schema: { tags: ['catalog'] } }, async () => cached('flags', 30, async () => {
    const rows = await db.select().from(schema.featureFlags);
    return Object.fromEntries(rows.map((f) => [f.key, f.enabled]));
  }));

  app.get('/v1/plans', { schema: { tags: ['billing'] } }, async () => {
    const ps = await db.select().from(schema.plans).where(eq(schema.plans.isActive, true));
    const prices = await db.select().from(schema.planPrices);
    return ps.map((p) => ({ ...p, prices: prices.filter((x) => x.planCode === p.code).map(({ stripePriceId: _s, ...rest }) => rest) }));
  });
  void lte;
}
