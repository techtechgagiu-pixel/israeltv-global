import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { EDGE_HEADERS } from './edge';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const FORWARD = ['cf-connecting-ip', 'cf-ipcountry', 'user-agent', 'accept-language', ...EDGE_HEADERS];

/**
 * Server-side GET against the internal API on behalf of the viewer (session cookie and edge headers are
 * forwarded, so plan and region decisions match what the browser would get). Returns null on any failure:
 * the client then fetches the data itself.
 */
export const serverApi = cache(async <T,>(path: string, timeoutMs = 2500): Promise<T | null> => {
  const h = await headers();
  const fwd: Record<string, string> = {};
  const cookie = (await cookies()).toString();
  if (cookie) fwd.cookie = cookie;
  for (const k of FORWARD) { const v = h.get(k); if (v) fwd[k] = v; }
  try {
    const r = await fetch(`${API}${path}`, { headers: fwd, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
});
