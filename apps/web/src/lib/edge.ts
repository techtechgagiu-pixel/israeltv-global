import { createHash, timingSafeEqual } from 'node:crypto';

/** Headers set by the edge proxy (infra/cloudflare/edge-worker.js); forwarded to the API, which re-checks the key. */
export const EDGE_HEADERS = ['x-itv-edge-key', 'x-itv-client-ip', 'x-itv-client-country'] as const;

const digest = (v: string) => createHash('sha256').update(v).digest();

export function hasEdgeKey(provided: string | null, secret: string): boolean {
  return !!provided && timingSafeEqual(digest(provided), digest(secret));
}

/**
 * When the app is served through the edge proxy, a request that did not come through it (someone opening the
 * origin's own hostname) is sent to the public origin instead. Returns the redirect target, or null to serve.
 */
export function canonicalRedirect(url: URL, edgeKey: string | null, env: { EDGE_PROXY_SECRET?: string; PUBLIC_ORIGIN?: string }): string | null {
  if (!env.EDGE_PROXY_SECRET || !env.PUBLIC_ORIGIN) return null;
  if (hasEdgeKey(edgeKey, env.EDGE_PROXY_SECRET)) return null;
  return new URL(url.pathname + url.search, env.PUBLIC_ORIGIN).toString();
}
