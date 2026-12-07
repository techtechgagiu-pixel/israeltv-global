import { afterEach, describe, expect, it, vi } from 'vitest';
import { canonicalRedirect, hasEdgeKey } from '../src/lib/edge';
// @ts-expect-error plain JS module deployed as-is to Cloudflare
import worker from '../../../infra/cloudflare/edge-worker.js';

const SECRET = 'edge-secret-edge-secret-edge-secret-01';
const env = { ORIGIN: 'https://web.example.onrender.com', EDGE_PROXY_SECRET: SECRET };

describe('edge key + canonical redirect (web)', () => {
  it('compares the key exactly', () => {
    expect(hasEdgeKey(SECRET, SECRET)).toBe(true);
    expect(hasEdgeKey('x', SECRET)).toBe(false);
    expect(hasEdgeKey(null, SECRET)).toBe(false);
  });
  it('redirects direct hits to the public origin only when configured', () => {
    const u = new URL('https://web.example.onrender.com/watch/kan-11?x=1');
    expect(canonicalRedirect(u, null, {})).toBeNull();
    expect(canonicalRedirect(u, null, { EDGE_PROXY_SECRET: SECRET, PUBLIC_ORIGIN: 'https://tv.example.org' })).toBe('https://tv.example.org/watch/kan-11?x=1');
    expect(canonicalRedirect(u, 'wrong', { EDGE_PROXY_SECRET: SECRET, PUBLIC_ORIGIN: 'https://tv.example.org' })).not.toBeNull();
    expect(canonicalRedirect(u, SECRET, { EDGE_PROXY_SECRET: SECRET, PUBLIC_ORIGIN: 'https://tv.example.org' })).toBeNull();
  });
});

describe('edge worker', () => {
  afterEach(() => vi.unstubAllGlobals());
  const capture = (res: Response) => {
    const calls: Request[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: URL, init: RequestInit) => { calls.push(new Request(u, init)); return res; }));
    return calls;
  };

  it('forwards to the origin with authenticated viewer headers and drops forged ones', async () => {
    const calls = capture(new Response('ok'));
    const req = new Request('https://tv.example.org/api/v1/channels?a=1', {
      headers: { 'cf-connecting-ip': '203.0.113.9', 'x-itv-client-ip': '1.1.1.1', 'x-itv-edge-key': 'forged', cookie: 'itv_session=abc' },
    });
    const res = await worker.fetch(req, env);
    expect(await res.text()).toBe('ok');
    const up = calls[0]!;
    expect(up.url).toBe('https://web.example.onrender.com/api/v1/channels?a=1');
    expect(up.headers.get('x-itv-client-ip')).toBe('203.0.113.9');
    expect(up.headers.get('x-itv-edge-key')).toBe(SECRET);
    expect(up.headers.get('cookie')).toBe('itv_session=abc');
    expect(up.headers.get('x-forwarded-host')).toBe('tv.example.org');
  });

  it('passes POST bodies and rewrites redirects that point at the origin host', async () => {
    const calls = capture(new Response(null, { status: 308, headers: { location: 'https://web.example.onrender.com/account' } }));
    const res = await worker.fetch(new Request('https://tv.example.org/api/v1/auth/login', { method: 'POST', body: '{"a":1}', headers: { 'content-type': 'application/json' } }), env);
    expect(await calls[0]!.text()).toBe('{"a":1}');
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://tv.example.org/account');
  });
});
