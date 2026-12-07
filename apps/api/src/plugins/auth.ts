import { clientIp } from '../lib/geo';
import fp from 'fastify-plugin';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { can, type Permission, type Role } from '@israeltv/shared';
import { db, schema } from '../db/client';
import { config } from '../config';
import { randomToken, safeEqual, sha256 } from '../lib/crypto';
import { forbidden, HttpError, unauthorized } from '../lib/errors';

export const SESSION_COOKIE = 'itv_session';

export interface AuthUser { id: string; email: string; role: Role; displayName: string; locale: string; timezone: string; showIsraelTime: boolean; mfaEnabled: boolean }
declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
    sessionId: string | null;
    csrfToken: string | null;
  }
}

export async function createSession(req: FastifyRequest, reply: FastifyReply, userId: string) {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const expiresAt = new Date(Date.now() + config.SESSION_TTL_DAYS * 86400_000);
  const ua = (req.headers['user-agent'] ?? '').slice(0, 300);
  await db.insert(schema.sessions).values({
    id: sha256(token), userId, csrfToken: csrf, userAgent: ua, ip: clientIp(req), deviceName: describeDevice(ua), expiresAt,
  });
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/', expires: expiresAt,
  });
  return { csrfToken: csrf };
}

export async function destroySession(req: FastifyRequest, reply: FastifyReply) {
  if (req.sessionId) await db.update(schema.sessions).set({ revokedAt: new Date() }).where(eq(schema.sessions.id, req.sessionId));
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function describeDevice(ua: string): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android TV|AFT|SmartTV|Tizen|Web0S/i.test(ua) ? 'Smart TV'
    : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${br} on ${os}`;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Routes that authenticate via their own signature (webhooks) skip origin/CSRF checks. */
const CSRF_EXEMPT = [/^\/v1\/billing\/webhook$/];

export default fp(async (app) => {
  app.decorateRequest('user', null);
  app.decorateRequest('sessionId', null);
  app.decorateRequest('csrfToken', null);

  app.addHook('onRequest', async (req) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token && token.length < 100) {
      const id = sha256(token);
      const rows = await db
        .select({ s: schema.sessions, u: schema.users })
        .from(schema.sessions)
        .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
        .where(and(eq(schema.sessions.id, id), isNull(schema.sessions.revokedAt), gt(schema.sessions.expiresAt, new Date()), isNull(schema.users.deletedAt)))
        .limit(1);
      const row = rows[0];
      if (row) {
        req.sessionId = id;
        req.csrfToken = row.s.csrfToken;
        req.user = {
          id: row.u.id, email: row.u.email, role: row.u.role, displayName: row.u.displayName, locale: row.u.locale,
          timezone: row.u.timezone, showIsraelTime: row.u.showIsraelTime, mfaEnabled: row.u.mfaEnabled,
        };
        if (Date.now() - row.s.lastSeenAt.getTime() > 5 * 60_000) {
          void db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.id, id)).catch(() => undefined);
        }
      }
    }

    // CSRF / cross-origin protection for state-changing requests.
    if (SAFE_METHODS.has(req.method) || CSRF_EXEMPT.some((r) => r.test(req.url.split('?')[0]!))) return;
    const origin = req.headers.origin ?? (req.headers.referer ? new URL(req.headers.referer).origin : undefined);
    if (origin && origin !== config.APP_ORIGIN && origin !== config.API_PUBLIC_URL) throw new HttpError(403, 'bad_origin', 'cross-origin request blocked');
    if (req.user) {
      const sent = req.headers['x-csrf-token'];
      if (typeof sent !== 'string' || !req.csrfToken || !safeEqual(sent, req.csrfToken)) throw new HttpError(403, 'csrf', 'missing or invalid CSRF token');
    }
  });
});

export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
export const requirePermission = (perm: Permission) => async (req: FastifyRequest) => {
  const u = requireUser(req);
  if (!can(u.role, perm)) throw forbidden(`missing permission ${perm}`);
};
export const authenticated = async (req: FastifyRequest) => { requireUser(req); };

/** Resolves the active profile (header x-profile-id) and verifies ownership. */
export async function activeProfile(req: FastifyRequest): Promise<typeof schema.profiles.$inferSelect> {
  const u = requireUser(req);
  const pid = req.headers['x-profile-id'];
  const all = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, u.id)).orderBy(schema.profiles.createdAt);
  const p = (typeof pid === 'string' && all.find((x) => x.id === pid)) || all[0];
  if (!p) throw new HttpError(409, 'no_profile', 'user has no profile');
  return p;
}
