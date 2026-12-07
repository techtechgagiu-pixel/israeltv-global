import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { config } from '../config';

/**
 * Server-Sent Events: pushes channel health transitions to connected clients
 * (players use it to fail over proactively; admin dashboard shows live status).
 * One Redis subscriber per process, fanned out in memory.
 */
type Listener = (msg: string) => void;
const listeners = new Set<Listener>();
let sub: Redis | null = null;
function ensureSubscriber() {
  if (sub) return;
  sub = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
  sub.subscribe('health').catch(() => undefined);
  sub.on('message', (_ch, msg) => listeners.forEach((l) => l(msg)));
}
export async function closeEvents() { if (sub) { await sub.quit().catch(() => undefined); sub = null; } }

export default async function eventRoutes(app: FastifyInstance) {
  app.get('/v1/events', { schema: { tags: ['realtime'] }, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, (req, reply) => {
    ensureSubscriber();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no',
    });
    reply.raw.write(`retry: 5000\nevent: hello\ndata: {}\n\n`);
    const send: Listener = (msg) => {
      const { channelId, status, at } = JSON.parse(msg) as { channelId: string; status: string; at: string };
      reply.raw.write(`event: health\ndata: ${JSON.stringify({ channelId, status, at })}\n\n`);
    };
    listeners.add(send);
    const ping = setInterval(() => reply.raw.write(`: ping\n\n`), 25_000);
    req.raw.on('close', () => { clearInterval(ping); listeners.delete(send); });
  });
}
