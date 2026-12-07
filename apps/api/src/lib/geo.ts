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
