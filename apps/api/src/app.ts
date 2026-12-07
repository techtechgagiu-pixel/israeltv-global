import { clientIp } from './lib/geo';
import Fastify, { type FastifyError } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { serializerCompiler, validatorCompiler, jsonSchemaTransform, hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import client from 'prom-client';
import { sql } from 'drizzle-orm';
import { config } from './config';
import { loggerOptions } from './lib/logger';
import { HttpError } from './lib/errors';
import { db } from './db/client';
import { redis } from './lib/redis';
import authPlugin from './plugins/auth';
import authRoutes from './modules/auth';
import catalogRoutes from './modules/catalog';
import meRoutes from './modules/me';
import adminRoutes from './modules/admin';
import billingRoutes from './modules/billing';
import aiRoutes from './modules/ai';
import eventRoutes from './modules/events';

export async function buildApp() {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : loggerOptions,
    // IP comes from clientIp() (CF-Connecting-IP), never from the spoofable X-Forwarded-For chain.
    trustProxy: false,
    bodyLimit: 1_000_000,
    genReqId: () => crypto.randomUUID(),
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // API serves JSON only; the web app sets the page CSP.
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], scriptSrc: ["'self'", "'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  await app.register(cookie, { secret: config.SESSION_SECRET });
  await app.register(rateLimit, {
    max: 300, timeWindow: '1 minute',
    redis: config.NODE_ENV === 'test' ? undefined : redis(),
    // tests simulate distinct clients via x-test-ip (honoured ONLY when NODE_ENV=test)
    keyGenerator: (req) => (config.NODE_ENV === 'test' && typeof req.headers['x-test-ip'] === 'string' ? req.headers['x-test-ip'] : clientIp(req)),
    errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, error: 'rate_limited', message: `Too many requests, retry in ${Math.ceil(ctx.ttl / 1000)}s` }),
  });
  await app.register(swagger, {
    openapi: { info: { title: 'IsraelTV Global API', version: '0.1.0', description: 'Control-plane API. Video is never proxied by this service.' }, servers: [{ url: '/api' }] },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send({ error: 'validation_error', message: 'invalid request', details: err.validation });
    }
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.code, message: err.message, details: err.details });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.code ?? 'bad_request', message: err.message });
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'internal_error', message: 'unexpected error', requestId: req.id });
  });

  // metrics
  const register = new client.Registry();
  client.collectDefaultMetrics({ register });
  const httpHist = new client.Histogram({ name: 'http_request_duration_seconds', help: 'HTTP latency', labelNames: ['method', 'route', 'status'], buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.5, 1, 2], registers: [register] });
  // Product metrics, computed at scrape time.
  new client.Gauge({
    name: 'itv_sources_by_health', help: 'Monitored channel sources by health status', labelNames: ['status'], registers: [register],
    async collect() {
      const rows = (await db.execute(sql`select health_status as status, count(*)::int as n from channel_sources where monitor group by 1`)).rows as Array<{ status: string; n: number }>;
      this.reset();
      for (const r of rows) this.set({ status: r.status }, r.n);
    },
  });
  new client.Gauge({
    name: 'itv_open_alerts', help: 'Unacknowledged admin alerts', registers: [register],
    async collect() { this.set(Number(((await db.execute(sql`select count(*)::int as n from admin_alerts where acknowledged_at is null`)).rows[0] as { n: number }).n)); },
  });
  app.addHook('onResponse', async (req, reply) => {
    httpHist.observe({ method: req.method, route: req.routeOptions.url ?? 'unknown', status: reply.statusCode }, reply.elapsedTime / 1000);
  });
  app.get('/metrics', { schema: { hide: true } }, async (req, reply) => {
    if (config.METRICS_TOKEN && req.headers.authorization !== `Bearer ${config.METRICS_TOKEN}`) return reply.code(401).send();
    reply.header('content-type', register.contentType);
    return register.metrics();
  });

  app.get('/healthz', { schema: { hide: true } }, async () => ({ ok: true }));
  app.get('/readyz', { schema: { hide: true } }, async (_req, reply) => {
    const checks: Record<string, boolean> = {};
    try { await db.execute(sql`select 1`); checks.db = true; } catch { checks.db = false; }
    try { checks.redis = (await redis().ping()) === 'PONG'; } catch { checks.redis = false; }
    const ok = Object.values(checks).every(Boolean);
    return reply.code(ok ? 200 : 503).send({ ok, checks });
  });

  await app.register(authPlugin);
  await app.register(authRoutes);
  await app.register(catalogRoutes);
  await app.register(meRoutes);
  await app.register(adminRoutes);
  await app.register(billingRoutes);
  await app.register(aiRoutes);
  await app.register(eventRoutes);
  return app;
}
