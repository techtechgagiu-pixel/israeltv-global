import { Redis } from 'ioredis';
import { config } from '../config';

let client: Redis | null = null;
export function redis(): Redis {
  client ??= new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false });
  return client;
}
export const bullConnection = () => ({ url: config.REDIS_URL });
export async function closeRedis() { if (client) { await client.quit(); client = null; } }

/** Small read-through cache helper for cacheable public endpoints. */
export async function cached<T>(key: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  try {
    const hit = await redis().get(key);
    if (hit) return JSON.parse(hit) as T;
  } catch { /* redis down → fall through to DB */ }
  const v = await fn();
  try { await redis().set(key, JSON.stringify(v), 'EX', ttlSec); } catch { /* ignore */ }
  return v;
}
export async function invalidate(prefix: string) {
  try {
    const keys = await redis().keys(`${prefix}*`);
    if (keys.length) await redis().del(...keys);
  } catch { /* ignore */ }
}
