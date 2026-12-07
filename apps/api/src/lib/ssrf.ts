import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { config } from '../config';

/**
 * SSRF-safe outbound fetch used ONLY by the health monitor and EPG importer.
 * - https only (http allowed only for explicitly allowlisted hosts in dev/test)
 * - host must be in allowlist (configured sources ∪ OUTBOUND_HOST_ALLOWLIST)
 * - every resolved IP must be public (no loopback / RFC1918 / link-local / ULA / metadata)
 * - redirects are followed manually and re-validated (max 3)
 * - response body capped
 * The backend never returns fetched media to clients: it is not a proxy.
 */
export class SsrfError extends Error {}

const V4_BLOCKS: Array<[string, number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const v4ToInt = (ip: string) => ip.split('.').reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;

export function isPrivateIp(ip: string): boolean {
  const fam = isIP(ip);
  if (fam === 4) {
    const n = v4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (v4ToInt(base) & mask);
    });
  }
  if (fam === 6) {
    const l = ip.toLowerCase();
    if (l === '::' || l === '::1') return true;
    if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(l) || l.startsWith('64:ff9b:') || l.startsWith('2001:db8');
  }
  return true; // not an IP → treat as unsafe
}

export interface SafeFetchOptions {
  allowHosts: Set<string>;
  timeoutMs?: number;
  maxBytes?: number;
  method?: 'GET' | 'HEAD';
  headers?: Record<string, string>;
  resolver?: (host: string) => Promise<string[]>;
}
export interface SafeFetchResult { status: number; url: string; headers: Headers; body: string; latencyMs: number; bytes: number }

const defaultResolver = async (host: string) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

export async function assertUrlAllowed(raw: string, opts: Pick<SafeFetchOptions, 'allowHosts' | 'resolver'>): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new SsrfError('invalid url'); }
  if (url.protocol !== 'https:') throw new SsrfError('only https is allowed');
  if (url.username || url.password) throw new SsrfError('credentials in url are not allowed');
  if (url.port && url.port !== '443') throw new SsrfError('non-standard port not allowed');
  const host = url.hostname.toLowerCase();
  if (!opts.allowHosts.has(host)) throw new SsrfError(`host not in allowlist: ${host}`);
  if (isIP(host)) throw new SsrfError('ip literals not allowed');
  const ips = await (opts.resolver ?? defaultResolver)(host);
  if (ips.length === 0 || ips.some(isPrivateIp)) throw new SsrfError(`host resolves to non-public address: ${host}`);
  return url;
}

export async function safeFetch(raw: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const started = performance.now();
  const maxBytes = opts.maxBytes ?? 2_000_000;
  let current = raw;
  for (let hop = 0; hop <= 3; hop++) {
    const url = await assertUrlAllowed(current, opts);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? config.HEALTH_CHECK_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: opts.method ?? 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'user-agent': 'IsraelTV-Global-HealthMonitor/1.0 (+contact: operator)', accept: '*/*', ...opts.headers },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, url).toString();
        await res.body?.cancel();
        continue;
      }
      let body = '';
      let bytes = 0;
      if (opts.method !== 'HEAD' && res.body) {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxBytes) { await reader.cancel(); break; }
          chunks.push(value);
        }
        body = Buffer.concat(chunks).toString('utf8');
      }
      return { status: res.status, url: url.toString(), headers: res.headers, body, bytes, latencyMs: Math.round(performance.now() - started) };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new SsrfError('too many redirects');
}
