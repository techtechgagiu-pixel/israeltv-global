import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, asc, desc, eq, gte, ilike, isNull, sql } from 'drizzle-orm';
import { channelInput, featureFlagInput, licenseInput, planInput, roleUpdateInput, sourceInput, can } from '@israeltv/shared';
import { db, schema } from '../db/client';
import { requirePermission, requireUser } from '../plugins/auth';
import { audit } from '../lib/audit';
import { forbidden, notFound, badRequest } from '../lib/errors';
import { invalidate } from '../lib/redis';
import { buildAllowHosts, checkSource } from './health/engine';
import { importEpgSource, importProgrammes } from './epg/importer';
import { parseXmltv } from './epg/xmltv';

const id = z.object({ id: z.string().uuid() });
const toCsv = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    let s = v == null ? '' : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV formula injection guard
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
};
const flush = async () => { await invalidate('channels:'); await invalidate('home:'); await invalidate('flags'); };

export default async function adminRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  app.addContentTypeParser(['application/xml', 'text/xml'], { parseAs: 'string', bodyLimit: 20_000_000 }, (_req, body, done) => done(null, body));
  const tags = ['admin'];

  app.get('/v1/admin/overview', { preHandler: requirePermission('health:read'), schema: { tags } }, async () => {
    const q = async (s: ReturnType<typeof sql>) => ((await db.execute(s)).rows[0] ?? {}) as Record<string, number>;
    const [users, subs, chans, viewers, alerts] = await Promise.all([
      q(sql`select count(*)::int as total, count(*) filter (where created_at > now() - interval '7 days')::int as new7d from users`),
      q(sql`select count(*) filter (where status in ('active','trialing'))::int as active, count(*) filter (where status='trialing')::int as trialing from subscriptions`),
      q(sql`select count(*)::int as total, count(*) filter (where is_active)::int as active from channels`),
      q(sql`select count(distinct session_key)::int as active from playback_events where created_at > now() - interval '2 minutes' and event in ('start','heartbeat')`),
      q(sql`select count(*)::int as open from admin_alerts where acknowledged_at is null`),
    ]);
    const health = (await db.execute(sql`select health_status as status, count(*)::int as n from channel_sources group by 1`)).rows;
    return { users, subscriptions: subs, channels: chans, activeViewers: viewers.active ?? 0, openAlerts: alerts.open ?? 0, sourceHealth: health };
  });

  // ---- Channels ----
  app.get('/v1/admin/channels', { preHandler: requirePermission('channels:read'), schema: { tags } }, async () => {
    const chans = await db.select().from(schema.channels).orderBy(asc(schema.channels.sortOrder), asc(schema.channels.name));
    const srcs = await db.select().from(schema.channelSources).orderBy(asc(schema.channelSources.priority));
    const lic = await db.select().from(schema.licenses);
    return chans.map((c) => ({ ...c, sources: srcs.filter((s) => s.channelId === c.id), licenses: lic.filter((l) => l.channelId === c.id) }));
  });
  app.post('/v1/admin/channels', { preHandler: requirePermission('channels:write'), schema: { tags, body: channelInput } }, async (req, reply) => {
    const [c] = await db.insert(schema.channels).values(req.body).returning();
    await audit(req, 'channel.create', { type: 'channel', id: c!.id }, { slug: c!.slug });
    await flush();
    return reply.code(201).send(c);
  });
  app.patch('/v1/admin/channels/:id', { preHandler: requirePermission('channels:write'), schema: { tags, params: id, body: channelInput.partial() } }, async (req) => {
    const [c] = await db.update(schema.channels).set({ ...req.body, updatedAt: new Date() }).where(eq(schema.channels.id, req.params.id)).returning();
    if (!c) throw notFound('channel');
    await audit(req, 'channel.update', { type: 'channel', id: c.id }, { fields: Object.keys(req.body) });
    await flush();
    return c;
  });
  app.delete('/v1/admin/channels/:id', { preHandler: requirePermission('channels:write'), schema: { tags, params: id } }, async (req) => {
    const [c] = await db.delete(schema.channels).where(eq(schema.channels.id, req.params.id)).returning();
    if (!c) throw notFound('channel');
    await audit(req, 'channel.delete', { type: 'channel', id: c.id }, { slug: c.slug });
    await flush();
    return { ok: true };
  });

  // ---- Sources ----
  app.post('/v1/admin/sources', { preHandler: requirePermission('sources:write'), schema: { tags, body: sourceInput } }, async (req, reply) => {
    if (req.body.isEnabled && !['public_authorized', 'official_embed'].includes(req.body.rightsStatus)) throw badRequest('rights_required', 'only authorized sources can be enabled');
    const [s] = await db.insert(schema.channelSources).values(req.body).returning();
    await audit(req, 'source.create', { type: 'source', id: s!.id }, { rights: s!.rightsStatus, type: s!.type });
    await flush();
    return reply.code(201).send(s);
  });
  app.patch('/v1/admin/sources/:id', { preHandler: requirePermission('sources:write'), schema: { tags, params: id, body: sourceInput.partial().omit({ channelId: true }) } }, async (req) => {
    const [cur] = await db.select().from(schema.channelSources).where(eq(schema.channelSources.id, req.params.id));
    if (!cur) throw notFound('source');
    const merged = { ...cur, ...req.body };
    if (merged.isEnabled && !['public_authorized', 'official_embed'].includes(merged.rightsStatus)) throw badRequest('rights_required', 'only authorized sources can be enabled');
    const [s] = await db.update(schema.channelSources).set({ ...req.body, updatedAt: new Date() }).where(eq(schema.channelSources.id, req.params.id)).returning();
    await audit(req, 'source.update', { type: 'source', id: s!.id }, { fields: Object.keys(req.body) });
    await flush();
    return s;
  });
  app.delete('/v1/admin/sources/:id', { preHandler: requirePermission('sources:write'), schema: { tags, params: id } }, async (req) => {
    await db.delete(schema.channelSources).where(eq(schema.channelSources.id, req.params.id));
    await audit(req, 'source.delete', { type: 'source', id: req.params.id });
    await flush();
    return { ok: true };
  });
  app.post('/v1/admin/sources/:id/check', { preHandler: requirePermission('sources:write'), config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { tags, params: id } }, async (req) => {
    const [s] = await db.select().from(schema.channelSources).where(eq(schema.channelSources.id, req.params.id));
    if (!s) throw notFound('source');
    const status = await checkSource(s, await buildAllowHosts());
    await flush();
    const [last] = await db.select().from(schema.healthChecks).where(eq(schema.healthChecks.sourceId, s.id)).orderBy(desc(schema.healthChecks.createdAt)).limit(1);
    return { status, check: last };
  });

  // ---- Licences / rights register ----
  app.get('/v1/admin/licenses', { preHandler: requirePermission('channels:read'), schema: { tags } }, async () =>
    db.select({ l: schema.licenses, channel: schema.channels.name }).from(schema.licenses).innerJoin(schema.channels, eq(schema.channels.id, schema.licenses.channelId)).orderBy(asc(schema.channels.name)));
  app.post('/v1/admin/licenses', { preHandler: requirePermission('licenses:write'), schema: { tags, body: licenseInput } }, async (req, reply) => {
    const b = req.body;
    const [l] = await db.insert(schema.licenses).values({ ...b, validFrom: b.validFrom ? new Date(b.validFrom) : null, validUntil: b.validUntil ? new Date(b.validUntil) : null }).returning();
    await audit(req, 'license.create', { type: 'license', id: l!.id });
    return reply.code(201).send(l);
  });
  app.patch('/v1/admin/licenses/:id', { preHandler: requirePermission('licenses:write'), schema: { tags, params: id, body: licenseInput.partial().omit({ channelId: true }) } }, async (req) => {
    const b = req.body;
    const [l] = await db.update(schema.licenses).set({ ...b, validFrom: b.validFrom ? new Date(b.validFrom) : undefined, validUntil: b.validUntil ? new Date(b.validUntil) : undefined, updatedAt: new Date() }).where(eq(schema.licenses.id, req.params.id)).returning();
    if (!l) throw notFound('license');
    await audit(req, 'license.update', { type: 'license', id: l.id });
    return l;
  });
  app.delete('/v1/admin/licenses/:id', { preHandler: requirePermission('licenses:write'), schema: { tags, params: id } }, async (req) => {
    await db.delete(schema.licenses).where(eq(schema.licenses.id, req.params.id));
    await audit(req, 'license.delete', { type: 'license', id: req.params.id });
    return { ok: true };
  });

  // ---- EPG sources ----
  const epgBody = z.object({ name: z.string().min(1).max(120), url: z.string().url().refine((u) => u.startsWith('https://')), channelMap: z.record(z.string(), z.string()).default({}), isEnabled: z.boolean().default(true), rightsNote: z.string().max(1000).optional() });
  app.get('/v1/admin/epg/sources', { preHandler: requirePermission('channels:read'), schema: { tags } }, async () => db.select().from(schema.epgSources));
  app.post('/v1/admin/epg/sources', { preHandler: requirePermission('epg:write'), schema: { tags, body: epgBody } }, async (req, reply) => {
    const [s] = await db.insert(schema.epgSources).values(req.body).returning();
    await audit(req, 'epg_source.create', { type: 'epg_source', id: s!.id });
    return reply.code(201).send(s);
  });
  app.patch('/v1/admin/epg/sources/:id', { preHandler: requirePermission('epg:write'), schema: { tags, params: id, body: epgBody.partial() } }, async (req) => {
    const [s] = await db.update(schema.epgSources).set(req.body).where(eq(schema.epgSources.id, req.params.id)).returning();
    if (!s) throw notFound('epg source');
    return s;
  });
  app.delete('/v1/admin/epg/sources/:id', { preHandler: requirePermission('epg:write'), schema: { tags, params: id } }, async (req) => {
    await db.delete(schema.epgSources).where(eq(schema.epgSources.id, req.params.id));
    return { ok: true };
  });
  app.post('/v1/admin/epg/sources/:id/import', { preHandler: requirePermission('epg:write'), schema: { tags, params: id } }, async (req) => {
    const r = await importEpgSource(req.params.id);
    await audit(req, 'epg.import', { type: 'epg_source', id: req.params.id }, r);
    return r;
  });
  app.post('/v1/admin/epg/upload', { preHandler: requirePermission('epg:write'), schema: { tags } }, async (req) => {
    if (typeof req.body !== 'string') throw badRequest('xml_required', 'send XMLTV with content-type application/xml');
    const parsed = parseXmltv(req.body);
    const r = await importProgrammes('upload', parsed.programmes, {});
    await audit(req, 'epg.upload', undefined, { ...r, rejected: parsed.rejected });
    return { ...r, rejected: parsed.rejected };
  });
  app.post('/v1/admin/programmes', { preHandler: requirePermission('epg:write'), schema: { tags, body: z.object({ channelId: z.string().uuid(), startsAt: z.string().datetime(), endsAt: z.string().datetime(), title: z.string().min(1).max(300), description: z.string().max(4000).optional(), category: z.string().max(80).optional() }) } }, async (req, reply) => {
    const b = req.body;
    if (new Date(b.endsAt) <= new Date(b.startsAt)) throw badRequest('invalid_range');
    const [p] = await db.insert(schema.programmes).values({ ...b, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), origin: 'manual' }).returning();
    await invalidate('epg:');
    return reply.code(201).send(p);
  });
  app.delete('/v1/admin/programmes/:id', { preHandler: requirePermission('epg:write'), schema: { tags, params: id } }, async (req) => {
    await db.delete(schema.programmes).where(eq(schema.programmes.id, req.params.id));
    await invalidate('epg:');
    return { ok: true };
  });

  // ---- Users ----
  app.get('/v1/admin/users', { preHandler: requirePermission('users:read'), schema: { tags, querystring: z.object({ q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1) }) } }, async (req) => {
    const where = req.query.q ? ilike(schema.users.email, `%${req.query.q.replace(/[%_\\]/g, '\\$&')}%`) : undefined;
    const rows = await db.select({ id: schema.users.id, email: schema.users.email, displayName: schema.users.displayName, role: schema.users.role, createdAt: schema.users.createdAt, mfaEnabled: schema.users.mfaEnabled, lockedUntil: schema.users.lockedUntil, emailVerifiedAt: schema.users.emailVerifiedAt })
      .from(schema.users).where(where).orderBy(desc(schema.users.createdAt)).limit(50).offset((req.query.page - 1) * 50);
    return rows;
  });
  app.patch('/v1/admin/users/:id/role', { preHandler: requirePermission('roles:write'), schema: { tags, params: id, body: roleUpdateInput } }, async (req) => {
    const me = requireUser(req);
    if (me.id === req.params.id) throw forbidden('cannot change your own role');
    const [u] = await db.update(schema.users).set({ role: req.body.role }).where(eq(schema.users.id, req.params.id)).returning();
    if (!u) throw notFound('user');
    await audit(req, 'user.role_change', { type: 'user', id: u.id }, { role: req.body.role });
    return { ok: true };
  });
  app.post('/v1/admin/users/:id/lock', { preHandler: requirePermission('users:write'), schema: { tags, params: id, body: z.object({ locked: z.boolean() }) } }, async (req) => {
    const [target] = await db.select().from(schema.users).where(eq(schema.users.id, req.params.id));
    if (!target) throw notFound('user');
    if (target.id === requireUser(req).id) throw forbidden('cannot lock your own account');
    if (target.role !== 'user' && !can(requireUser(req).role, 'roles:write')) throw forbidden('only super admins can lock staff');
    await db.update(schema.users).set({ lockedUntil: req.body.locked ? new Date('2999-01-01') : null, failedLogins: 0 }).where(eq(schema.users.id, target.id));
    if (req.body.locked) await db.update(schema.sessions).set({ revokedAt: new Date() }).where(and(eq(schema.sessions.userId, target.id), isNull(schema.sessions.revokedAt)));
    await audit(req, req.body.locked ? 'user.lock' : 'user.unlock', { type: 'user', id: target.id });
    return { ok: true };
  });

  // ---- Plans & subscriptions ----
  app.get('/v1/admin/subscriptions', { preHandler: requirePermission('subscriptions:read'), schema: { tags } }, async () =>
    db.select({ s: schema.subscriptions, email: schema.users.email }).from(schema.subscriptions).innerJoin(schema.users, eq(schema.users.id, schema.subscriptions.userId)).orderBy(desc(schema.subscriptions.updatedAt)).limit(200));
  app.get('/v1/admin/plans', { preHandler: requirePermission('subscriptions:read'), schema: { tags } }, async () => {
    const ps = await db.select().from(schema.plans);
    const prices = await db.select().from(schema.planPrices);
    return ps.map((p) => ({ ...p, prices: prices.filter((x) => x.planCode === p.code) }));
  });
  app.put('/v1/admin/plans/:code', { preHandler: requirePermission('subscriptions:write'), schema: { tags, params: z.object({ code: z.enum(['free', 'premium', 'family']) }), body: planInput } }, async (req) => {
    const { prices, ...plan } = req.body;
    if (plan.code !== req.params.code) throw badRequest('code_mismatch');
    await db.insert(schema.plans).values(plan).onConflictDoUpdate({ target: schema.plans.code, set: { ...plan, updatedAt: new Date() } });
    for (const p of prices) {
      await db.insert(schema.planPrices).values({ ...p, planCode: plan.code }).onConflictDoUpdate({ target: [schema.planPrices.planCode, schema.planPrices.currency, schema.planPrices.interval], set: { amountMinor: p.amountMinor, stripePriceId: p.stripePriceId ?? null } });
    }
    await audit(req, 'plan.update', { type: 'plan', id: plan.code });
    return { ok: true };
  });

  // ---- Health ----
  app.get('/v1/admin/health', { preHandler: requirePermission('health:read'), schema: { tags } }, async () =>
    db.select({ s: schema.channelSources, channel: schema.channels.name, slug: schema.channels.slug }).from(schema.channelSources).innerJoin(schema.channels, eq(schema.channels.id, schema.channelSources.channelId)).orderBy(asc(schema.channels.sortOrder)));
  app.get('/v1/admin/health/:id/history', { preHandler: requirePermission('health:read'), schema: { tags, params: id } }, async (req) =>
    db.select().from(schema.healthChecks).where(eq(schema.healthChecks.sourceId, req.params.id)).orderBy(desc(schema.healthChecks.createdAt)).limit(100));
  app.get('/v1/admin/alerts', { preHandler: requirePermission('health:read'), schema: { tags } }, async () =>
    db.select().from(schema.adminAlerts).orderBy(desc(schema.adminAlerts.createdAt)).limit(100));
  app.post('/v1/admin/alerts/:id/ack', { preHandler: requirePermission('health:read'), schema: { tags, params: id } }, async (req) => {
    await db.update(schema.adminAlerts).set({ acknowledgedAt: new Date() }).where(eq(schema.adminAlerts.id, req.params.id));
    return { ok: true };
  });

  // ---- Analytics ----
  app.get('/v1/admin/analytics/playback', { preHandler: requirePermission('analytics:read'), schema: { tags, querystring: z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }) } }, async (req) => {
    const since = new Date(Date.now() - req.query.days * 86400_000);
    const perChannel = (await db.execute(sql`
      select c.slug, c.name,
        count(*) filter (where e.event='start')::int as starts,
        count(*) filter (where e.event='error')::int as errors,
        count(*) filter (where e.event='stall')::int as stalls,
        round(avg(e.startup_ms) filter (where e.event='start'))::int as avg_startup_ms,
        round(percentile_cont(0.95) within group (order by e.startup_ms) filter (where e.event='start'))::int as p95_startup_ms,
        round(avg(e.bitrate_kbps))::int as avg_bitrate_kbps,
        coalesce(sum(e.dropped_frames),0)::bigint as dropped_frames,
        round(avg(e.live_latency_ms))::int as avg_live_latency_ms,
        coalesce(sum(e.watched_seconds),0)::bigint as watched_seconds
      from playback_events e join channels c on c.id = e.channel_id
      where e.created_at >= ${since} group by c.slug, c.name order by starts desc`)).rows;
    const perDay = (await db.execute(sql`
      select date_trunc('day', created_at) as day, count(*) filter (where event='start')::int as starts, count(*) filter (where event='error')::int as errors, count(distinct session_key)::int as viewers
      from playback_events where created_at >= ${since} group by 1 order by 1`)).rows;
    const topErrors = (await db.execute(sql`select error_code, count(*)::int as n from playback_events where event='error' and created_at >= ${since} group by 1 order by 2 desc limit 10`)).rows;
    return { perChannel, perDay, topErrors };
  });

  // ---- Feature flags ----
  app.get('/v1/admin/flags', { preHandler: requirePermission('channels:read'), schema: { tags } }, async () => db.select().from(schema.featureFlags).orderBy(asc(schema.featureFlags.key)));
  app.put('/v1/admin/flags/:key', { preHandler: requirePermission('flags:write'), schema: { tags, params: z.object({ key: z.string().max(64) }), body: featureFlagInput } }, async (req) => {
    if (req.body.key !== req.params.key) throw badRequest('key_mismatch');
    await db.insert(schema.featureFlags).values(req.body).onConflictDoUpdate({ target: schema.featureFlags.key, set: { ...req.body, updatedAt: new Date() } });
    await audit(req, 'flag.update', { type: 'flag', id: req.body.key }, { enabled: req.body.enabled });
    await flush();
    return { ok: true };
  });

  // ---- Notifications ----
  const notifBody = z.object({ title: z.string().min(1).max(140), body: z.string().min(1).max(2000), audience: z.enum(['all', 'premium', 'staff']).default('all'), level: z.enum(['info', 'warning', 'critical']).default('info'), isPublished: z.boolean().default(false) });
  app.get('/v1/admin/notifications', { preHandler: requirePermission('channels:read'), schema: { tags } }, async () => db.select().from(schema.notifications).orderBy(desc(schema.notifications.createdAt)).limit(100));
  app.post('/v1/admin/notifications', { preHandler: requirePermission('notifications:write'), schema: { tags, body: notifBody } }, async (req, reply) => {
    const [n] = await db.insert(schema.notifications).values({ ...req.body, createdBy: requireUser(req).id }).returning();
    await audit(req, 'notification.create', { type: 'notification', id: n!.id });
    return reply.code(201).send(n);
  });
  app.patch('/v1/admin/notifications/:id', { preHandler: requirePermission('notifications:write'), schema: { tags, params: id, body: notifBody.partial() } }, async (req) => {
    const [n] = await db.update(schema.notifications).set(req.body).where(eq(schema.notifications.id, req.params.id)).returning();
    if (!n) throw notFound('notification');
    return n;
  });
  app.delete('/v1/admin/notifications/:id', { preHandler: requirePermission('notifications:write'), schema: { tags, params: id } }, async (req) => {
    await db.delete(schema.notifications).where(eq(schema.notifications.id, req.params.id));
    return { ok: true };
  });

  // ---- Audit & reports ----
  app.get('/v1/admin/audit', { preHandler: requirePermission('audit:read'), schema: { tags, querystring: z.object({ page: z.coerce.number().int().min(1).default(1), action: z.string().max(64).optional() }) } }, async (req) =>
    db.select({ a: schema.auditLogs, actor: schema.users.email }).from(schema.auditLogs).leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.actorId))
      .where(req.query.action ? ilike(schema.auditLogs.action, `${req.query.action.replace(/[%_\\]/g, '\\$&')}%`) : undefined)
      .orderBy(desc(schema.auditLogs.createdAt)).limit(100).offset((req.query.page - 1) * 100));

  app.get('/v1/admin/reports/:kind', { preHandler: requirePermission('reports:export'), schema: { tags, params: z.object({ kind: z.enum(['users', 'playback', 'health', 'subscriptions', 'channels']) }) } }, async (req, reply) => {
    let rows: Record<string, unknown>[] = [];
    const since = new Date(Date.now() - 30 * 86400_000);
    switch (req.params.kind) {
      case 'users': rows = await db.select({ id: schema.users.id, email: schema.users.email, role: schema.users.role, locale: schema.users.locale, createdAt: schema.users.createdAt }).from(schema.users); break;
      case 'playback': rows = await db.select().from(schema.playbackEvents).where(gte(schema.playbackEvents.createdAt, since)).limit(100000); break;
      case 'health': rows = await db.select().from(schema.healthChecks).where(gte(schema.healthChecks.createdAt, since)).limit(100000); break;
      case 'subscriptions': rows = await db.select().from(schema.subscriptions); break;
      case 'channels': rows = (await db.select().from(schema.channels)).map(({ researchNotes: _r, ...c }) => c); break;
    }
    await audit(req, 'report.export', { type: 'report', id: req.params.kind }, { rows: rows.length });
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${req.params.kind}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return toCsv(rows);
  });
}
