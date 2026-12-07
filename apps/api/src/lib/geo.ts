import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { FastifyRequest } from 'fastify';
import { config } from '../config';

function header(req: FastifyRequest, name: string): string | undefined {
  const h = req.headers[name];
  return (Array.isArray(h) ? h[0] : h)?.trim() || undefined;
}

const digest = (v: string) => createHash('sha256').update(v).digest();
const edgeKey = config.EDGE_PROXY_SECRET ? digest(config.EDGE_PROXY_SECRET) : null;

/**
 * True when the request was forwarded by our own edge proxy (it carries EDGE_PROXY_SECRET in x-itv-edge-key).
 * Only then are the x-itv-client-* headers trusted; anyone else sending them is ignored.
 */
export function fromTrustedEdge(req: FastifyRequest): boolean {
  if (!edgeKey) return false;
  const k = header(req, 'x-itv-edge-key');
  return !!k && timingSafeEqual(digest(k), edgeKey);
}

function country(v: string | undefined): string | null {
  return v && /^[A-Z]{2}$/i.test(v) && v.toUpperCase() !== 'XX' ? v.toUpperCase() : null;
}

/**
 * Viewer country, used only to *respect* restrictions, never to bypass them. Sources, in order:
 * the edge proxy's x-itv-client-country (authenticated), CF-IPCountry when TRUST_PROXY=true, DEFAULT_COUNTRY in dev.
 */
export function viewerCountry(req: FastifyRequest): string | null {
  if (fromTrustedEdge(req)) return country(header(req, 'x-itv-client-country'));
  if (config.TRUST_PROXY) return country(header(req, 'cf-ipcountry'));
  return config.DEFAULT_COUNTRY;
}

/**
 * Client IP used for rate limiting, lockout, sessions and audit. Sources, in order: the edge proxy's
 * x-itv-client-ip (authenticated), CF-Connecting-IP when TRUST_PROXY=true (Cloudflare overwrites it), the socket.
 * X-Forwarded-For is never used: its leftmost entry is client-controlled.
 */
export function clientIp(req: FastifyRequest): string {
  if (fromTrustedEdge(req)) {
    const v = header(req, 'x-itv-client-ip');
    if (v && isIP(v)) return v;
  }
  if (config.TRUST_PROXY) {
    const v = header(req, 'cf-connecting-ip');
    if (v && isIP(v)) return v;
  }
  return req.socket.remoteAddress ?? req.ip;
}
