import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { verify } from '@node-rs/argon2';
import { isValidTimeZone, preferencesInput, profileInput } from '@israeltv/shared';
import { db, schema } from '../db/client';
import { activeProfile, authenticated, destroySession, requireUser } from '../plugins/auth';
import { badRequest, HttpError, notFound, unauthorized } from '../lib/errors';
import { audit } from '../lib/audit';
import { planLimits, userPlan } from './plan';
import { recommendFor } from './recommend';

export default async function meRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  app.addHook('preHandler', async (req) => { if (req.url.startsWith('/v1/me')) await authenticated(req); });

  app.patch('/v1/me', { schema: { tags: ['me'], body: preferencesInput.extend({ displayName: z.string().min(1).max(80).optional() }) } }, async (req) => {
    const u = requireUser(req);
    if (req.body.timezone && !isValidTimeZone(req.body.timezone)) throw badRequest('invalid_timezone');
    await db.update(schema.users).set(req.body).where(eq(schema.users.id, u.id));
    return { ok: true };
  });

  // Sessions / devices
  app.get('/v1/me/sessions', { schema: { tags: ['me'] } }, async (req) => {
    const u = requireUser(req);
    const rows = await db.select().from(schema.sessions)
      .where(and(eq(schema.sessions.userId, u.id), isNull(schema.sessions.revokedAt), gt(schema.sessions.expiresAt, new Date())))
      .orderBy(desc(schema.sessions.lastSeenAt));
    // the session id is a hash; expose a short handle only
    return rows.map((s) => ({ id: s.id.slice(0, 16), deviceName: s.deviceName, ip: s.ip, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, current: s.id === req.sessionId }));
  });
  app.delete('/v1/me/sessions/:id', { schema: { tags: ['me'], params: z.object({ id: z.string().regex(/^[0-9a-f]{16}$/) }) } }, async (req) => {
    const u = requireUser(req);
    await db.update(schema.sessions).set({ revokedAt: new Date() }).where(and(eq(schema.sessions.userId, u.id), sql`left(${schema.sessions.id}, 16) = ${req.params.id}`));
    await audit(req, 'session.revoked', { type: 'user', id: u.id });
    return { ok: true };
  });
  app.post('/v1/me/sessions/revoke-others', { schema: { tags: ['me'] } }, async (req) => {
    const u = requireUser(req);
    await db.update(schema.sessions).set({ revokedAt: new Date() }).where(and(eq(schema.sessions.userId, u.id), ne(schema.sessions.id, req.sessionId!), isNull(schema.sessions.revokedAt)));
    return { ok: true };
  });

  // Profiles + parental control
  app.get('/v1/me/profiles', { schema: { tags: ['me'] } }, async (req) => db.select().from(schema.profiles).where(eq(schema.profiles.userId, requireUser(req).id)).orderBy(schema.profiles.createdAt));
  app.post('/v1/me/profiles', { schema: { tags: ['me'], body: profileInput } }, async (req, reply) => {
    const u = requireUser(req);
    const { maxProfiles } = await planLimits(await userPlan(u.id));
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(schema.profiles).where(eq(schema.profiles.userId, u.id))) as [{ n: number }];
    if (n >= maxProfiles) throw new HttpError(402, 'plan_limit', `your plan allows ${maxProfiles} profile(s)`);
    const [p] = await db.insert(schema.profiles).values({ ...req.body, userId: u.id, maxParentalRating: req.body.isKids ? Math.min(req.body.maxParentalRating, 8) : req.body.maxParentalRating }).returning();
    return reply.code(201).send(p);
  });
  app.patch('/v1/me/profiles/:id', { schema: { tags: ['me'], params: z.object({ id: z.string().uuid() }), body: profileInput.partial() } }, async (req) => {
    const u = requireUser(req);
    const [p] = await db.update(schema.profiles).set(req.body).where(and(eq(schema.profiles.id, req.params.id), eq(schema.profiles.userId, u.id))).returning();
    if (!p) throw notFound('profile');
    return p;
  });
  app.delete('/v1/me/profiles/:id', { schema: { tags: ['me'], params: z.object({ id: z.string().uuid() }) } }, async (req) => {
    const u = requireUser(req);
    const all = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, u.id));
    if (all.length <= 1) throw badRequest('last_profile', 'cannot delete the last profile');
    await db.delete(schema.profiles).where(and(eq(schema.profiles.id, req.params.id), eq(schema.profiles.userId, u.id)));
    return { ok: true };
  });

  // Favorites
  app.get('/v1/me/favorites', { schema: { tags: ['me'] } }, async (req) => {
    const p = await activeProfile(req);
    const rows = await db.select({ channelId: schema.favorites.channelId }).from(schema.favorites).where(eq(schema.favorites.profileId, p.id)).orderBy(desc(schema.favorites.createdAt));
    return rows.map((r) => r.channelId);
  });
  app.put('/v1/me/favorites/:channelId', { schema: { tags: ['me'], params: z.object({ channelId: z.string().uuid() }) } }, async (req) => {
    const p = await activeProfile(req);
    await db.insert(schema.favorites).values({ profileId: p.id, channelId: req.params.channelId }).onConflictDoNothing();
    return { ok: true };
  });
  app.delete('/v1/me/favorites/:channelId', { schema: { tags: ['me'], params: z.object({ channelId: z.string().uuid() }) } }, async (req) => {
    const p = await activeProfile(req);
    await db.delete(schema.favorites).where(and(eq(schema.favorites.profileId, p.id), eq(schema.favorites.channelId, req.params.channelId)));
    return { ok: true };
  });

  // History
  app.get('/v1/me/history', { schema: { tags: ['me'] } }, async (req) => {
    const p = await activeProfile(req);
    return db.select().from(schema.watchHistory).where(eq(schema.watchHistory.profileId, p.id)).orderBy(desc(schema.watchHistory.lastWatchedAt)).limit(30);
  });
  app.delete('/v1/me/history', { schema: { tags: ['me'] } }, async (req) => {
    const p = await activeProfile(req);
    await db.delete(schema.watchHistory).where(eq(schema.watchHistory.profileId, p.id));
    return { ok: true };
  });

  // Reminders
  app.get('/v1/me/reminders', { schema: { tags: ['me'] } }, async (req) => {
    const p = await activeProfile(req);
    return db.select({ id: schema.reminders.id, programme: schema.programmes, channelSlug: schema.channels.slug, channelName: schema.channels.name })
      .from(schema.reminders)
      .innerJoin(schema.programmes, eq(schema.programmes.id, schema.reminders.programmeId))
      .innerJoin(schema.channels, eq(schema.channels.id, schema.programmes.channelId))
      .where(and(eq(schema.reminders.profileId, p.id), gt(schema.programmes.endsAt, new Date())))
      .orderBy(schema.programmes.startsAt);
  });
  app.put('/v1/me/reminders/:programmeId', { schema: { tags: ['me'], params: z.object({ programmeId: z.string().uuid() }) } }, async (req) => {
    const p = await activeProfile(req);
    const [prog] = await db.select().from(schema.programmes).where(eq(schema.programmes.id, req.params.programmeId));
    if (!prog) throw notFound('programme');
    await db.insert(schema.reminders).values({ profileId: p.id, programmeId: prog.id }).onConflictDoNothing();
    return { ok: true };
  });
  app.delete('/v1/me/reminders/:programmeId', { schema: { tags: ['me'], params: z.object({ programmeId: z.string().uuid() }) } }, async (req) => {
    const p = await activeProfile(req);
    await db.delete(schema.reminders).where(and(eq(schema.reminders.profileId, p.id), eq(schema.reminders.programmeId, req.params.programmeId)));
    return { ok: true };
  });

  app.get('/v1/me/recommendations', { schema: { tags: ['me'] } }, async (req) => recommendFor((await activeProfile(req)).id));

  // GDPR: export & delete
  app.get('/v1/me/export', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } }, schema: { tags: ['me'] } }, async (req, reply) => {
    const u = requireUser(req);
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, u.id));
    const profiles = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, u.id));
    const pids = profiles.map((p) => p.id);
    const data = {
      exportedAt: new Date().toISOString(),
      user: { id: user!.id, email: user!.email, displayName: user!.displayName, locale: user!.locale, timezone: user!.timezone, createdAt: user!.createdAt, mfaEnabled: user!.mfaEnabled },
      profiles,
      favorites: pids.length ? await db.select().from(schema.favorites).where(inArray(schema.favorites.profileId, pids)) : [],
      watchHistory: pids.length ? await db.select().from(schema.watchHistory).where(inArray(schema.watchHistory.profileId, pids)) : [],
      reminders: pids.length ? await db.select().from(schema.reminders).where(inArray(schema.reminders.profileId, pids)) : [],
      sessions: (await db.select().from(schema.sessions).where(eq(schema.sessions.userId, u.id))).map((s) => ({ deviceName: s.deviceName, ip: s.ip, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, revokedAt: s.revokedAt })),
      subscriptions: await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, u.id)),
      invoices: await db.select().from(schema.invoices).where(eq(schema.invoices.userId, u.id)),
      passkeys: (await db.select().from(schema.passkeys).where(eq(schema.passkeys.userId, u.id))).map((p) => ({ name: p.name, createdAt: p.createdAt })),
      playbackEvents: await db.select().from(schema.playbackEvents).where(eq(schema.playbackEvents.userId, u.id)).limit(10000),
    };
    await audit(req, 'gdpr.export', { type: 'user', id: u.id });
    reply.header('content-disposition', 'attachment; filename="israeltv-data-export.json"');
    return data;
  });

  app.post('/v1/me/delete', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } }, schema: { tags: ['me'], body: z.object({ password: z.string().max(256).optional(), confirm: z.literal('DELETE') }) } }, async (req, reply) => {
    const u = requireUser(req);
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, u.id));
    if (user?.passwordHash && !(await verify(user.passwordHash, req.body.password ?? '').catch(() => false))) throw unauthorized('password incorrect');
    await audit(req, 'gdpr.delete', { type: 'user', id: u.id });
    await destroySession(req, reply);
    // Hard delete cascades profiles, favorites, history, sessions, passkeys. Invoices/audit keep a null user reference (legal retention).
    await db.delete(schema.users).where(eq(schema.users.id, u.id));
    return { ok: true };
  });
}
