import { isIP } from 'node:net';
import type { FastifyRequest } from 'fastify';
import { config } from '../config';

/**
 * Viewer country. In production behind Cloudflare we read CF-IPCountry (only
 * when TRUST_PROXY=true so clients cannot spoof it). Locally we fall back to
 * DEFAULT_COUNTRY. Used only to *respect* restrictions – never to bypass them.
 */
export function viewerCountry(req: FastifyRequest): string | null {
  if (config.TRUST_PROXY) {
    const h = req.headers['cf-ipcountry'];
    const v = Array.isArray(h) ? h[0] : h;
    if (v && /^[A-Z]{2}$/i.test(v) && v.toUpperCase() !== 'XX') return v.toUpperCase();
    return null;
  }
  return config.DEFAULT_COUNTRY;
}

/**
 * Client IP used for rate limiting, lockout, sessions and audit.
 * Behind Cloudflare (TRUST_PROXY=true) we use CF-Connecting-IP, which the edge overwrites, instead of
 * X-Forwarded-For (whose leftmost entry is client-controlled). The API must then be reachable only via
 * Cloudflare / the web tier (see DEPLOYMENT.md), otherwise the header could be forged.
 */
export function clientIp(req: FastifyRequest): string {
  if (config.TRUST_PROXY) {
    const h = req.headers['cf-connecting-ip'];
    const v = (Array.isArray(h) ? h[0] : h)?.trim();
    if (v && isIP(v)) return v;
  }
  return req.socket.remoteAddress ?? req.ip;
}
