import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { hash, verify } from '@node-rs/argon2';
import * as OTPAuth from 'otpauth';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { loginInput, registerInput, resetConfirmInput, resetRequestInput } from '@israeltv/shared';
import { db, schema } from '../db/client';
import { config } from '../config';
import { createSession, destroySession, requireUser, activeProfile } from '../plugins/auth';
import { decrypt, encrypt, randomToken, sha256 } from '../lib/crypto';
import { HttpError, badRequest, unauthorized } from '../lib/errors';
import { audit } from '../lib/audit';
import { sendMail } from '../lib/mailer';
import { userPlan, planLimits } from './plan';

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const; // OWASP 2023 baseline
const DUMMY_HASH = await hash('dummy-password-for-timing', ARGON);
const MAX_FAILED = 8;
const LOCK_MINUTES = 15;

export const hashPassword = (p: string) => hash(p, ARGON);

async function sessionPayload(userId: string, csrfToken: string | null) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) return null;
  const profiles = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId)).orderBy(schema.profiles.createdAt);
  const plan = await userPlan(userId);
  const limits = await planLimits(plan);
  return {
    user: { id: u.id, email: u.email, displayName: u.displayName, role: u.role, locale: u.locale, timezone: u.timezone, showIsraelTime: u.showIsraelTime, mfaEnabled: u.mfaEnabled, emailVerified: !!u.emailVerifiedAt },
    profiles, plan, limits: { maxProfiles: limits.maxProfiles, maxDevices: limits.maxDevices, maxMultiview: limits.maxMultiview }, csrfToken,
  };
}

function totpFor(secret: string, email: string) {
  return new OTPAuth.TOTP({ issuer: 'IsraelTV Global', label: email, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) });
}

async function storeChallenge(challenge: string, userId: string | null) {
  await db.insert(schema.authTokens).values({ type: 'webauthn_challenge', tokenHash: sha256(challenge), userId, payload: { challenge }, expiresAt: new Date(Date.now() + 5 * 60_000) });
}
async function consumeChallenge(challenge: string) {
  const [row] = await db.update(schema.authTokens).set({ usedAt: new Date() })
    .where(and(eq(schema.authTokens.tokenHash, sha256(challenge)), eq(schema.authTokens.type, 'webauthn_challenge'), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date())))
    .returning();
  if (!row) throw badRequest('challenge_invalid', 'challenge expired or already used');
  return row;
}
const rpOrigin = () => config.APP_ORIGIN;

export async function enforceDeviceLimit(userId: string) {
  const plan = await userPlan(userId);
  const { maxDevices } = await planLimits(plan);
  const active = await db.select({ id: schema.sessions.id }).from(schema.sessions)
    .where(and(eq(schema.sessions.userId, userId), isNull(schema.sessions.revokedAt), gt(schema.sessions.expiresAt, new Date())))
    .orderBy(schema.sessions.lastSeenAt);
  // revoke the oldest sessions beyond the plan's device limit (keep room for the new one)
  const excess = active.length - (maxDevices - 1);
  for (let i = 0; i < excess; i++) await db.update(schema.sessions).set({ revokedAt: new Date() }).where(eq(schema.sessions.id, active[i]!.id));
}

export default async function authRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  app.get('/v1/auth/providers', { schema: { tags: ['auth'] } }, async () => ({
    password: true,
    passkeys: true,
    google: !!(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET),
    apple: !!(config.APPLE_CLIENT_ID && config.APPLE_TEAM_ID && config.APPLE_KEY_ID && config.APPLE_PRIVATE_KEY),
  }));

  app.get('/v1/auth/session', { schema: { tags: ['auth'] } }, async (req) => {
    if (!req.user) return { user: null, profiles: [], plan: 'free', csrfToken: null };
    return sessionPayload(req.user.id, req.csrfToken);
  });

  app.post('/v1/auth/register', { ...strict, schema: { tags: ['auth'], body: registerInput } }, async (req, reply) => {
    const body = req.body;
    const exists = await db.select({ id: schema.users.id }).from(schema.users).where(sql`lower(${schema.users.email}) = ${body.email}`).limit(1);
    if (exists.length) throw new HttpError(409, 'email_taken', 'an account with this email already exists');
    const [u] = await db.insert(schema.users).values({ email: body.email, passwordHash: await hashPassword(body.password), displayName: body.displayName, locale: body.locale }).returning();
    await db.insert(schema.profiles).values({ userId: u!.id, name: body.displayName });
    const verifyToken = randomToken();
    await db.insert(schema.authTokens).values({ type: 'email_verify', tokenHash: sha256(verifyToken), userId: u!.id, expiresAt: new Date(Date.now() + 48 * 3600_000) });
    await sendMail(body.email, 'Verify your IsraelTV Global account', `${config.APP_ORIGIN}/auth/verify?token=${verifyToken}`);
    const { csrfToken } = await createSession(req, reply, u!.id);
    await audit(req, 'auth.register', { type: 'user', id: u!.id });
    return reply.code(201).send(await sessionPayload(u!.id, csrfToken));
  });

  app.post('/v1/auth/verify-email', { ...strict, schema: { tags: ['auth'], body: z.object({ token: z.string().min(20).max(200) }) } }, async (req) => {
    const [t] = await db.update(schema.authTokens).set({ usedAt: new Date() })
      .where(and(eq(schema.authTokens.tokenHash, sha256(req.body.token)), eq(schema.authTokens.type, 'email_verify'), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date())))
      .returning();
    if (!t?.userId) throw badRequest('token_invalid');
    await db.update(schema.users).set({ emailVerifiedAt: new Date() }).where(eq(schema.users.id, t.userId));
    return { ok: true };
  });

  app.post('/v1/auth/login', { ...strict, schema: { tags: ['auth'], body: loginInput } }, async (req, reply) => {
    const { email, password, totp } = req.body;
    const [u] = await db.select().from(schema.users).where(and(sql`lower(${schema.users.email}) = ${email}`, isNull(schema.users.deletedAt))).limit(1);
    if (u?.lockedUntil && u.lockedUntil > new Date()) throw new HttpError(429, 'account_locked', 'too many failed attempts, try again later');
    const ok = await verify(u?.passwordHash ?? DUMMY_HASH, password).catch(() => false);
    if (!u || !u.passwordHash || !ok) {
      if (u) {
        const failed = u.failedLogins + 1;
        await db.update(schema.users).set({ failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null }).where(eq(schema.users.id, u.id));
        await audit(req, 'auth.login_failed', { type: 'user', id: u.id }, { failed });
      }
      throw unauthorized('invalid email or password');
    }
    if (u.mfaEnabled) {
      if (!totp) throw new HttpError(401, 'mfa_required', 'two-factor code required');
      if (totpFor(decrypt(u.mfaSecret!), u.email).validate({ token: totp, window: 1 }) === null) throw new HttpError(401, 'mfa_invalid', 'invalid two-factor code');
    }
    await db.update(schema.users).set({ failedLogins: 0, lockedUntil: null }).where(eq(schema.users.id, u.id));
    await enforceDeviceLimit(u.id);
    const { csrfToken } = await createSession(req, reply, u.id);
    await audit(req, 'auth.login', { type: 'user', id: u.id });
    return sessionPayload(u.id, csrfToken);
  });

  app.post('/v1/auth/logout', { schema: { tags: ['auth'] } }, async (req, reply) => {
    await destroySession(req, reply);
    return { ok: true };
  });

  app.post('/v1/auth/password/reset-request', { ...strict, schema: { tags: ['auth'], body: resetRequestInput } }, async (req) => {
    const [u] = await db.select().from(schema.users).where(and(sql`lower(${schema.users.email}) = ${req.body.email}`, isNull(schema.users.deletedAt))).limit(1);
    if (u) {
      const token = randomToken();
      await db.insert(schema.authTokens).values({ type: 'password_reset', tokenHash: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + 30 * 60_000) });
      await sendMail(u.email, 'Reset your password', `${config.APP_ORIGIN}/auth/reset?token=${token}`);
      await audit(req, 'auth.reset_requested', { type: 'user', id: u.id });
    }
    return { ok: true }; // identical response whether or not the account exists
  });

  app.post('/v1/auth/password/reset-confirm', { ...strict, schema: { tags: ['auth'], body: resetConfirmInput } }, async (req) => {
    const [t] = await db.update(schema.authTokens).set({ usedAt: new Date() })
      .where(and(eq(schema.authTokens.tokenHash, sha256(req.body.token)), eq(schema.authTokens.type, 'password_reset'), isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date())))
      .returning();
    if (!t?.userId) throw badRequest('token_invalid', 'reset link invalid or expired');
    await db.update(schema.users).set({ passwordHash: await hashPassword(req.body.password), failedLogins: 0, lockedUntil: null }).where(eq(schema.users.id, t.userId));
    await db.update(schema.sessions).set({ revokedAt: new Date() }).where(and(eq(schema.sessions.userId, t.userId), isNull(schema.sessions.revokedAt)));
    await audit(req, 'auth.password_reset', { type: 'user', id: t.userId });
    return { ok: true };
  });

  app.post('/v1/auth/password/change', { ...strict, schema: { tags: ['auth'], body: z.object({ current: z.string().max(256), next: z.string().min(10).max(256) }) } }, async (req) => {
    const user = requireUser(req);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
    if (!u?.passwordHash || !(await verify(u.passwordHash, req.body.current).catch(() => false))) throw unauthorized('current password incorrect');
    await db.update(schema.users).set({ passwordHash: await hashPassword(req.body.next) }).where(eq(schema.users.id, user.id));
    await audit(req, 'auth.password_changed', { type: 'user', id: user.id });
    return { ok: true };
  });

  // ---- MFA (TOTP) ----
  app.post('/v1/auth/mfa/setup', { schema: { tags: ['auth'] } }, async (req) => {
    const user = requireUser(req);
    const secret = new OTPAuth.Secret({ size: 20 }).base32;
    await db.update(schema.users).set({ mfaSecret: encrypt(secret), mfaEnabled: false }).where(eq(schema.users.id, user.id));
    return { secret, otpauthUrl: totpFor(secret, user.email).toString() };
  });
  app.post('/v1/auth/mfa/enable', { ...strict, schema: { tags: ['auth'], body: z.object({ code: z.string().regex(/^\d{6}$/) }) } }, async (req) => {
    const user = requireUser(req);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
    if (!u?.mfaSecret) throw badRequest('mfa_not_setup');
    if (totpFor(decrypt(u.mfaSecret), u.email).validate({ token: req.body.code, window: 1 }) === null) throw badRequest('mfa_invalid', 'invalid code');
    await db.update(schema.users).set({ mfaEnabled: true }).where(eq(schema.users.id, user.id));
    await audit(req, 'auth.mfa_enabled', { type: 'user', id: user.id });
    return { ok: true };
  });
  app.post('/v1/auth/mfa/disable', { ...strict, schema: { tags: ['auth'], body: z.object({ code: z.string().regex(/^\d{6}$/) }) } }, async (req) => {
    const user = requireUser(req);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
    if (!u?.mfaEnabled || !u.mfaSecret) throw badRequest('mfa_not_enabled');
    if (totpFor(decrypt(u.mfaSecret), u.email).validate({ token: req.body.code, window: 1 }) === null) throw badRequest('mfa_invalid', 'invalid code');
    await db.update(schema.users).set({ mfaEnabled: false, mfaSecret: null }).where(eq(schema.users.id, user.id));
    await audit(req, 'auth.mfa_disabled', { type: 'user', id: user.id });
    return { ok: true };
  });

  // ---- Passkeys (WebAuthn) ----
  app.post('/v1/auth/passkeys/register/options', { schema: { tags: ['auth'] } }, async (req) => {
    const user = requireUser(req);
    const existing = await db.select().from(schema.passkeys).where(eq(schema.passkeys.userId, user.id));
    const opts = await generateRegistrationOptions({
      rpName: config.WEBAUTHN_RP_NAME, rpID: config.WEBAUTHN_RP_ID, userName: user.email, userDisplayName: user.displayName,
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports as never })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    });
    await storeChallenge(opts.challenge, user.id);
    return opts;
  });
  app.post('/v1/auth/passkeys/register/verify', { schema: { tags: ['auth'], body: z.object({ response: z.any(), name: z.string().max(60).optional() }) } }, async (req) => {
    const user = requireUser(req);
    const resp = req.body.response as { response?: { clientDataJSON?: string } };
    const clientData = JSON.parse(Buffer.from(resp?.response?.clientDataJSON ?? '', 'base64url').toString() || '{}') as { challenge?: string };
    if (!clientData.challenge) throw badRequest('bad_response');
    const ch = await consumeChallenge(clientData.challenge);
    if (ch.userId !== user.id) throw badRequest('challenge_invalid');
    const v = await verifyRegistrationResponse({ response: req.body.response, expectedChallenge: clientData.challenge, expectedOrigin: rpOrigin(), expectedRPID: config.WEBAUTHN_RP_ID });
    if (!v.verified || !v.registrationInfo) throw badRequest('passkey_invalid');
    const cred = v.registrationInfo.credential;
    await db.insert(schema.passkeys).values({ id: cred.id, userId: user.id, publicKey: Buffer.from(cred.publicKey), counter: cred.counter, transports: cred.transports ?? [], name: req.body.name ?? 'Passkey' });
    await audit(req, 'auth.passkey_added', { type: 'user', id: user.id });
    return { ok: true };
  });
  app.post('/v1/auth/passkeys/login/options', { ...strict, schema: { tags: ['auth'] } }, async () => {
    const opts = await generateAuthenticationOptions({ rpID: config.WEBAUTHN_RP_ID, userVerification: 'preferred' });
    await storeChallenge(opts.challenge, null);
    return opts;
  });
  app.post('/v1/auth/passkeys/login/verify', { ...strict, schema: { tags: ['auth'], body: z.object({ response: z.any() }) } }, async (req, reply) => {
    const resp = req.body.response as { id?: string; response?: { clientDataJSON?: string } };
    const clientData = JSON.parse(Buffer.from(resp?.response?.clientDataJSON ?? '', 'base64url').toString() || '{}') as { challenge?: string };
    if (!clientData.challenge || !resp.id) throw badRequest('bad_response');
    await consumeChallenge(clientData.challenge);
    const [pk] = await db.select().from(schema.passkeys).where(eq(schema.passkeys.id, resp.id));
    if (!pk) throw unauthorized('unknown passkey');
    const v = await verifyAuthenticationResponse({
      response: req.body.response, expectedChallenge: clientData.challenge, expectedOrigin: rpOrigin(), expectedRPID: config.WEBAUTHN_RP_ID,
      credential: { id: pk.id, publicKey: new Uint8Array(pk.publicKey), counter: pk.counter, transports: pk.transports as never },
    });
    if (!v.verified) throw unauthorized('passkey verification failed');
    await db.update(schema.passkeys).set({ counter: v.authenticationInfo.newCounter, lastUsedAt: new Date() }).where(eq(schema.passkeys.id, pk.id));
    await enforceDeviceLimit(pk.userId);
    const { csrfToken } = await createSession(req, reply, pk.userId);
    await audit(req, 'auth.login_passkey', { type: 'user', id: pk.userId });
    return sessionPayload(pk.userId, csrfToken);
  });
  app.get('/v1/auth/passkeys', { schema: { tags: ['auth'] } }, async (req) => {
    const user = requireUser(req);
    return db.select({ id: schema.passkeys.id, name: schema.passkeys.name, createdAt: schema.passkeys.createdAt, lastUsedAt: schema.passkeys.lastUsedAt }).from(schema.passkeys).where(eq(schema.passkeys.userId, user.id));
  });
  app.delete('/v1/auth/passkeys/:id', { schema: { tags: ['auth'], params: z.object({ id: z.string().max(512) }) } }, async (req) => {
    const user = requireUser(req);
    await db.delete(schema.passkeys).where(and(eq(schema.passkeys.id, req.params.id), eq(schema.passkeys.userId, user.id)));
    return { ok: true };
  });

  // ---- Google OIDC (authorization code flow). Activated only when credentials exist. ----
  app.get('/v1/auth/oauth/google/start', { schema: { tags: ['auth'] } }, async (_req, reply) => {
    if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) throw new HttpError(501, 'provider_not_configured', 'Google Sign-In requires GOOGLE_CLIENT_ID/SECRET (see DEPLOYMENT.md)');
    const state = randomToken(16);
    reply.setCookie('itv_oauth_state', state, { httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/', maxAge: 600 });
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({ client_id: config.GOOGLE_CLIENT_ID, redirect_uri: `${config.APP_ORIGIN}/api/v1/auth/oauth/google/callback`, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' }).toString();
    return reply.redirect(u.toString());
  });
  app.get('/v1/auth/oauth/google/callback', { schema: { tags: ['auth'], querystring: z.object({ code: z.string().max(2000), state: z.string().max(200) }) } }, async (req, reply) => {
    if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) throw new HttpError(501, 'provider_not_configured');
    if (req.cookies.itv_oauth_state !== req.query.state) throw badRequest('state_mismatch');
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: req.query.code, client_id: config.GOOGLE_CLIENT_ID, client_secret: config.GOOGLE_CLIENT_SECRET, redirect_uri: `${config.APP_ORIGIN}/api/v1/auth/oauth/google/callback`, grant_type: 'authorization_code' }),
    });
    if (!tokenRes.ok) throw new HttpError(502, 'oauth_exchange_failed');
    const { id_token } = (await tokenRes.json()) as { id_token: string };
    // id_token came directly from Google over TLS in exchange for our secret; decode claims.
    const claims = JSON.parse(Buffer.from(id_token.split('.')[1]!, 'base64url').toString()) as { sub: string; email: string; email_verified: boolean; name?: string; aud: string; iss: string };
    if (claims.aud !== config.GOOGLE_CLIENT_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || !claims.email_verified) throw unauthorized('invalid google identity');
    const userId = await linkOAuth('google', claims.sub, claims.email.toLowerCase(), claims.name ?? claims.email.split('@')[0]!);
    await createSession(req, reply, userId);
    await audit(req, 'auth.login_oauth', { type: 'user', id: userId }, { provider: 'google' });
    return reply.redirect(`${config.APP_ORIGIN}/`);
  });
  app.get('/v1/auth/oauth/apple/start', { schema: { tags: ['auth'] } }, async () => {
    throw new HttpError(501, 'provider_not_configured', 'Apple Sign-In adapter requires an Apple Developer account (APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY). See DEPLOYMENT.md.');
  });

  // profiles helper endpoint used by the web app after switching profiles
  app.get('/v1/auth/active-profile', { schema: { tags: ['auth'] } }, async (req) => activeProfile(req));
}

async function linkOAuth(provider: string, providerUserId: string, email: string, name: string): Promise<string> {
  const [link] = await db.select().from(schema.oauthAccounts).where(and(eq(schema.oauthAccounts.provider, provider), eq(schema.oauthAccounts.providerUserId, providerUserId)));
  if (link) return link.userId;
  let [u] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`).limit(1);
  if (!u) {
    [u] = await db.insert(schema.users).values({ email, displayName: name, emailVerifiedAt: new Date() }).returning();
    await db.insert(schema.profiles).values({ userId: u!.id, name });
  }
  await db.insert(schema.oauthAccounts).values({ provider, providerUserId, userId: u!.id });
  return u!.id;
}
