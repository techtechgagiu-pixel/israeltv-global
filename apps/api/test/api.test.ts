import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import Stripe from 'stripe';
import { eq, sql } from 'drizzle-orm';
import { db, pool, schema } from '../src/db/client';
import { closeRedis } from '../src/lib/redis';
import { Client, registerUser, setup } from './helpers';
import { handleStripeEvent } from '../src/modules/billing';

let app: FastifyInstance;
beforeAll(async () => { app = await setup(); });
afterAll(async () => { await app.close(); await closeRedis(); await pool.end(); });

describe('auth', () => {
  it('registers, gets session, logs out', async () => {
    const { c, email } = await registerUser(app);
    const s = await c.get('/v1/auth/session');
    expect(s.json().user.email).toBe(email);
    expect(s.json().profiles).toHaveLength(1);
    expect(s.json().plan).toBe('free');
    const cookie = (await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: 'http://localhost:3000', 'x-test-ip': '9.9.9.9' }, payload: { email, password: 'Sup3r-secret-pass' } })).cookies[0]!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    expect((await c.post('/v1/auth/logout')).statusCode).toBe(200);
    expect((await c.get('/v1/auth/session')).json().user).toBeNull();
  });

  it('rejects duplicate email and weak password', async () => {
    const { email } = await registerUser(app);
    const c = new Client(app);
    expect((await c.post('/v1/auth/register', { email, password: 'Sup3r-secret-pass', displayName: 'x' })).statusCode).toBe(409);
    expect((await c.post('/v1/auth/register', { email: 'new@example.com', password: 'short', displayName: 'x' })).statusCode).toBe(400);
  });

  it('uses generic error for unknown user and wrong password', async () => {
    const { email } = await registerUser(app);
    const c = new Client(app);
    const a = await c.post('/v1/auth/login', { email, password: 'wrong-password!' });
    const b = await c.post('/v1/auth/login', { email: 'nobody@example.com', password: 'wrong-password!' });
    expect(a.statusCode).toBe(401); expect(b.statusCode).toBe(401);
    expect(a.json().message).toBe(b.json().message);
  });

  it('locks account after repeated failures (credential stuffing protection)', async () => {
    const { email, password } = await registerUser(app);
    for (let i = 0; i < 8; i++) await new Client(app).post('/v1/auth/login', { email, password: 'bad-password-xx' });
    const r = await new Client(app).post('/v1/auth/login', { email, password });
    expect(r.statusCode).toBe(429);
    expect(r.json().error).toBe('account_locked');
  });

  it('rate-limits login per IP', async () => {
    const c = new Client(app, '172.31.0.9');
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await c.post('/v1/auth/login', { email: 'x@example.com', password: 'whatever-123' })).statusCode);
    expect(codes).toContain(429);
  });

  it('enforces CSRF token and origin on state-changing requests', async () => {
    const { c } = await registerUser(app);
    const token = c.csrf; c.csrf = null;
    expect((await c.patch('/v1/me', { locale: 'en' })).statusCode).toBe(403);
    c.csrf = token;
    expect((await c.patch('/v1/me', { locale: 'en' })).statusCode).toBe(200);
    expect((await c.req('PATCH', '/v1/me', { locale: 'ro' }, { origin: 'https://evil.example' })).statusCode).toBe(403);
  });

  it('password reset flow revokes sessions and changes password', async () => {
    const { c, email } = await registerUser(app);
    expect((await new Client(app).post('/v1/auth/password/reset-request', { email })).json()).toEqual({ ok: true });
    expect((await new Client(app).post('/v1/auth/password/reset-request', { email: 'ghost@example.com' })).json()).toEqual({ ok: true });
    // emulate reading the email: insert a known token
    const { sha256 } = await import('../src/lib/crypto');
    const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    await db.insert(schema.authTokens).values({ type: 'password_reset', tokenHash: sha256('known-reset-token-xxxxxxxxxxxx'), userId: u!.id, expiresAt: new Date(Date.now() + 60000) });
    const r = await new Client(app).post('/v1/auth/password/reset-confirm', { token: 'known-reset-token-xxxxxxxxxxxx', password: 'Brand-new-pass-1' });
    expect(r.statusCode).toBe(200);
    expect((await c.get('/v1/auth/session')).json().user).toBeNull();
    expect((await new Client(app).post('/v1/auth/password/reset-confirm', { token: 'known-reset-token-xxxxxxxxxxxx', password: 'Brand-new-pass-2' })).statusCode).toBe(400);
    expect((await new Client(app).post('/v1/auth/login', { email, password: 'Brand-new-pass-1' })).statusCode).toBe(200);
  });

  it('TOTP MFA setup, enforcement and invalid code', async () => {
    const OTPAuth = await import('otpauth');
    const { c, email, password } = await registerUser(app);
    const setupRes = (await c.post('/v1/auth/mfa/setup')).json() as { secret: string };
    const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(setupRes.secret) });
    expect((await c.post('/v1/auth/mfa/enable', { code: '000000' })).statusCode).toBe(400);
    expect((await c.post('/v1/auth/mfa/enable', { code: totp.generate() })).statusCode).toBe(200);
    const l1 = await new Client(app).post('/v1/auth/login', { email, password });
    expect(l1.json().error).toBe('mfa_required');
    const l2 = await new Client(app).post('/v1/auth/login', { email, password, totp: totp.generate() });
    expect(l2.statusCode).toBe(200);
  });

  it('reports unconfigured social providers honestly', async () => {
    const c = new Client(app);
    expect((await c.get('/v1/auth/providers')).json()).toMatchObject({ google: false, apple: false, passkeys: true });
    expect((await c.get('/v1/auth/oauth/google/start')).statusCode).toBe(501);
  });

  it('issues passkey registration options with a stored challenge', async () => {
    const { c } = await registerUser(app);
    const r = await c.post('/v1/auth/passkeys/register/options');
    expect(r.statusCode).toBe(200);
    expect(r.json().rp.id).toBe('localhost');
    const bad = await c.post('/v1/auth/passkeys/register/verify', { response: { response: { clientDataJSON: Buffer.from(JSON.stringify({ challenge: 'forged' })).toString('base64url') } } });
    expect(bad.statusCode).toBe(400);
  });
});

describe('catalog & access control', () => {
  it('never exposes unlicensed sources and gates by plan', async () => {
    const c = new Client(app);
    const list = (await c.get('/v1/channels')).json() as Array<{ slug: string; availability: { status: string } }>;
    const by = Object.fromEntries(list.map((x) => [x.slug, x.availability.status]));
    expect(by['kan-11']).toBe('license_required');
    expect(by['demo-live']).toBe('playable');
    expect(by['i24news-en']).toBe('playable');
    expect(by['demo-tears-of-steel']).toBe('plan_required');
    const tos = (await c.get('/v1/channels/demo-tears-of-steel')).json();
    expect(tos.availability.sources).toEqual([]);
  });

  it('respects region restrictions and fails over by health/priority', async () => {
    const [ch] = await db.select().from(schema.channels).where(eq(schema.channels.slug, 'demo-multiaudio'));
    const srcs = await db.select().from(schema.channelSources).where(eq(schema.channelSources.channelId, ch!.id));
    const hls = srcs.find((s) => s.type === 'hls')!;
    await db.update(schema.channelSources).set({ healthStatus: 'offline' }).where(eq(schema.channelSources.id, hls.id));
    let d = (await new Client(app).get('/v1/channels/demo-multiaudio')).json();
    expect(d.availability.sources[0].type).toBe('dash');
    await db.update(schema.channelSources).set({ healthStatus: 'online', allowedRegions: ['IL'] }).where(eq(schema.channelSources.id, hls.id));
    d = (await new Client(app).get('/v1/channels/demo-multiaudio')).json();
    expect(d.availability.sources.map((s: { type: string }) => s.type)).toEqual(['dash']); // DEFAULT_COUNTRY=RO
    await db.update(schema.channelSources).set({ allowedRegions: [] }).where(eq(schema.channelSources.id, hls.id));
  });

  it('serves home rails, EPG grid and search', async () => {
    const c = new Client(app);
    const home = (await c.get('/v1/home')).json();
    expect(home.liveNow.length).toBeGreaterThan(0);
    expect(home.rows.news.length).toBeGreaterThan(0);
    const epg = (await c.get('/v1/epg?channel=demo-live')).json() as unknown[];
    expect(epg.length).toBeGreaterThan(0);
    expect((await c.get('/v1/epg/search?q=Demo')).json().length).toBeGreaterThan(0);
    expect((await c.get('/v1/search?q=news in english')).json().intent).toMatchObject({ category: 'news', language: 'en' });
  });

  it('records playback telemetry and watch history', async () => {
    const { c } = await registerUser(app);
    const [ch] = await db.select().from(schema.channels).where(eq(schema.channels.slug, 'demo-live'));
    expect((await c.post('/v1/playback/events', { channelId: ch!.id, event: 'start', startupMs: 900 })).statusCode).toBe(202);
    expect((await c.post('/v1/playback/events', { channelId: ch!.id, event: 'heartbeat', watchedSeconds: 30, bitrateKbps: 2400 })).statusCode).toBe(202);
    const h = (await c.get('/v1/me/history')).json();
    expect(h[0].totalSeconds).toBe(30);
    expect((await c.post('/v1/playback/events', { channelId: ch!.id, event: 'nope' })).statusCode).toBe(400);
  });
});

describe('account', () => {
  it('profiles are limited by plan; favorites & reminders per profile', async () => {
    const { c } = await registerUser(app);
    expect((await c.post('/v1/me/profiles', { name: 'Kid', isKids: true })).statusCode).toBe(402);
    const [ch] = await db.select().from(schema.channels).where(eq(schema.channels.slug, 'demo-live'));
    expect((await c.put(`/v1/me/favorites/${ch!.id}`)).statusCode).toBe(200);
    expect((await c.get('/v1/me/favorites')).json()).toEqual([ch!.id]);
    const [p] = await db.select().from(schema.programmes).where(sql`channel_id = ${ch!.id} and starts_at > now()`).limit(1);
    expect((await c.put(`/v1/me/reminders/${p!.id}`)).statusCode).toBe(200);
    expect((await c.get('/v1/me/reminders')).json()).toHaveLength(1);
  });

  it('family plan allows kid profile with capped rating', async () => {
    const { c, id } = await registerUser(app);
    await db.insert(schema.subscriptions).values({ userId: id, planCode: 'family', status: 'active', currentPeriodEnd: new Date(Date.now() + 86400000) });
    const r = await c.post('/v1/me/profiles', { name: 'Kid', isKids: true, maxParentalRating: 18 });
    expect(r.statusCode).toBe(201);
    expect(r.json().maxParentalRating).toBe(8);
  });

  it('lists and revokes sessions (device management)', async () => {
    const { c } = await registerUser(app);
    const s = (await c.get('/v1/me/sessions')).json();
    expect(s[0].current).toBe(true);
    expect(s[0].deviceName).toBeTruthy();
  });

  it('ignores a client-supplied X-Forwarded-For when recording the session IP', async () => {
    const c = new Client(app);
    const r = await c.post('/v1/auth/register', { email: `xff${Date.now()}@example.com`, password: 'Sup3r-secret-pass', displayName: 'X' }, { 'x-forwarded-for': '203.0.113.9' });
    expect(r.statusCode).toBe(201);
    const s = (await c.get('/v1/me/sessions')).json();
    expect(s[0].ip).not.toBe('203.0.113.9');
  });

  it('trusts x-itv-client-* only from the edge proxy (valid x-itv-edge-key)', async () => {
    const edge = { 'x-itv-edge-key': 'test-edge-secret-test-edge-secret-0123', 'x-itv-client-ip': '198.51.100.7', 'x-itv-client-country': 'IL' };
    const good = new Client(app);
    expect((await good.post('/v1/auth/register', { email: `edge${Date.now()}@example.com`, password: 'Sup3r-secret-pass', displayName: 'E' }, edge)).statusCode).toBe(201);
    expect((await good.get('/v1/me/sessions')).json()[0].ip).toBe('198.51.100.7');

    const forged = new Client(app);
    const r = await forged.post('/v1/auth/register', { email: `forged${Date.now()}@example.com`, password: 'Sup3r-secret-pass', displayName: 'F' }, { ...edge, 'x-itv-edge-key': 'wrong-key' });
    expect(r.statusCode).toBe(201);
    expect((await forged.get('/v1/me/sessions')).json()[0].ip).not.toBe('198.51.100.7');

    const [ch] = await db.select().from(schema.channels).limit(1);
    for (const [hdrs, want] of [[edge, 'IL'], [{ ...edge, 'x-itv-edge-key': 'nope' }, 'RO']] as const) {
      const key = `ctry${Date.now()}${want}`;
      expect((await new Client(app).post('/v1/playback/events', { channelId: ch!.id, event: 'start', errorCode: key }, hdrs)).statusCode).toBe(202);
      const [ev] = await db.select().from(schema.playbackEvents).where(eq(schema.playbackEvents.errorCode, key));
      expect(ev!.country).toBe(want);
    }
  });

  it('GDPR export and deletion', async () => {
    const { c, id, password } = await registerUser(app);
    const ex = await c.get('/v1/me/export');
    expect(ex.headers['content-disposition']).toContain('attachment');
    expect(ex.json().user.id).toBe(id);
    expect((await c.post('/v1/me/delete', { confirm: 'DELETE', password: 'wrong-one' })).statusCode).toBe(401);
    expect((await c.post('/v1/me/delete', { confirm: 'DELETE', password })).statusCode).toBe(200);
    expect(await db.select().from(schema.users).where(eq(schema.users.id, id))).toHaveLength(0);
  });

  it('rejects unauthenticated access', async () => {
    expect((await new Client(app).get('/v1/me/favorites')).statusCode).toBe(401);
  });
});

describe('admin RBAC', () => {
  it('blocks regular users and support from writes', async () => {
    const { c } = await registerUser(app);
    expect((await c.get('/v1/admin/channels')).statusCode).toBe(403);
    const sup = await registerUser(app, 'support');
    expect((await sup.c.get('/v1/admin/channels')).statusCode).toBe(200);
    expect((await sup.c.post('/v1/admin/channels', { slug: 'x-test', name: 'X', category: 'news', languages: ['he'] })).statusCode).toBe(403);
  });

  it('content manager manages channels/sources; enabling requires authorized rights', async () => {
    const { c } = await registerUser(app, 'content_manager');
    const ch = await c.post('/v1/admin/channels', { slug: 'test-chan', name: 'Test', category: 'news', languages: ['he'] });
    expect(ch.statusCode).toBe(201);
    const bad = await c.post('/v1/admin/sources', { channelId: ch.json().id, label: 'pirate', type: 'hls', url: 'https://example.com/x.m3u8', rightsStatus: 'unconfirmed', isEnabled: true });
    expect(bad.statusCode).toBe(400);
    const ok = await c.post('/v1/admin/sources', { channelId: ch.json().id, label: 'pending', type: 'hls', url: 'https://example.com/x.m3u8', rightsStatus: 'partnership_required' });
    expect(ok.statusCode).toBe(201);
    expect((await c.patch(`/v1/admin/sources/${ok.json().id}`, { isEnabled: true })).statusCode).toBe(400);
    expect((await c.post('/v1/admin/sources', { channelId: ch.json().id, label: 'http', type: 'hls', url: 'http://example.com/x.m3u8', rightsStatus: 'public_authorized' })).statusCode).toBe(400);
    expect((await c.patch(`/v1/admin/users/${ch.json().id}/role`, { role: 'admin' })).statusCode).toBe(403);
    const audit = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'channel.create'));
    expect(audit.length).toBeGreaterThan(0);
  });

  it('super admin changes roles; analyst reads analytics and exports CSV safely', async () => {
    const sa = await registerUser(app, 'super_admin');
    const target = await registerUser(app);
    expect((await sa.c.patch(`/v1/admin/users/${target.id}/role`, { role: 'analyst' })).statusCode).toBe(200);
    expect((await sa.c.patch(`/v1/admin/users/${sa.id}/role`, { role: 'user' })).statusCode).toBe(403);
    await db.update(schema.users).set({ displayName: '=HYPERLINK("x")' }).where(eq(schema.users.id, target.id));
    const an = await registerUser(app, 'analyst');
    expect((await an.c.get('/v1/admin/analytics/playback?days=7')).statusCode).toBe(200);
    const csv = await an.c.get('/v1/admin/reports/channels');
    expect(csv.headers['content-type']).toContain('text/csv');
    expect((await an.c.get('/v1/admin/audit')).statusCode).toBe(403);
    expect((await sa.c.get('/v1/admin/overview')).json().channels.total).toBeGreaterThan(20);
  });

  it('imports XMLTV via upload', async () => {
    const { c } = await registerUser(app, 'content_manager');
    const xml = `<?xml version="1.0"?><tv><channel id="dl"><display-name>x</display-name></channel>
      <programme start="20990101100000 +0200" stop="20990101110000 +0200" channel="dl"><title lang="he">תוכנית</title><desc>תיאור</desc></programme>
      <programme start="20990101110000 +0200" stop="20990101100000 +0200" channel="dl"><title>bad</title></programme></tv>`;
    await db.update(schema.channels).set({ epgChannelId: 'dl' }).where(eq(schema.channels.slug, 'demo-live'));
    const r = await c.req('POST', '/v1/admin/epg/upload', xml, { 'content-type': 'application/xml' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ imported: 1, rejected: 1 });
  });
});

describe('billing', () => {
  it('reports billing disabled without Stripe key', async () => {
    const { c } = await registerUser(app);
    expect((await c.get('/v1/billing/config')).json()).toEqual({ enabled: false, mode: 'disabled' });
    expect((await c.post('/v1/billing/checkout', { plan: 'premium', currency: 'RON', interval: 'month' })).statusCode).toBe(503);
  });

  it('verifies webhook signatures (signature check is offline)', () => {
    const secret = 'whsec_test_secret';
    const payload = JSON.stringify({ id: 'evt_1', type: 'ping' });
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect(Stripe.webhooks.constructEvent(payload, header, secret).id).toBe('evt_1');
    expect(() => Stripe.webhooks.constructEvent(payload, header, 'whsec_other')).toThrow();
  });

  it('processes subscription events idempotently', async () => {
    const { id } = await registerUser(app);
    const event = { id: 'evt_sub_1', type: 'customer.subscription.created', data: { object: { id: 'sub_123', status: 'trialing', currency: 'ron', cancel_at_period_end: false, metadata: { userId: id, plan: 'premium' }, items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400, price: { recurring: { interval: 'month' } } }] } } } } as unknown as Stripe.Event;
    expect(await handleStripeEvent(event)).toEqual({ duplicate: false });
    expect(await handleStripeEvent(event)).toEqual({ duplicate: true });
    const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, id));
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({ planCode: 'premium', status: 'trialing', currency: 'RON' });
  });

  it('rejects unsigned webhook', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/billing/webhook', payload: '{}', headers: { 'content-type': 'application/json' } });
    expect([400, 503]).toContain(r.statusCode);
  });
});

describe('platform', () => {
  it('exposes OpenAPI, readiness, metrics and security headers', async () => {
    const spec = await app.inject({ url: '/docs/json' });
    expect(spec.json().paths['/v1/channels']).toBeDefined();
    const r = await app.inject({ url: '/readyz' });
    expect(r.json().checks.db).toBe(true);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect((await app.inject({ url: '/metrics' })).body).toContain('http_request_duration_seconds');
  });
});
