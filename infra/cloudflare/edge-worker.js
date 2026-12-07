/**
 * IsraelTV Global edge proxy — a Cloudflare Worker on the public hostname (e.g. tv.noventra.ro).
 *
 * Forwards every request unchanged to the web service (ORIGIN) and tells it who the viewer is:
 *   x-itv-client-ip       CF-Connecting-IP of the viewer (set by Cloudflare, cannot be forged by the client)
 *   x-itv-client-country  request.cf.country
 *   x-itv-edge-key        EDGE_PROXY_SECRET — the web and the API trust the two headers above only with it
 * Client-supplied x-itv-* headers are dropped. Nothing is cached, transcoded or rewritten except redirects that
 * point at the origin's own hostname. Video is not proxied: players fetch it from the broadcasters' CDNs.
 *
 * Bindings: ORIGIN (plain text, e.g. https://israeltv-web.onrender.com), EDGE_PROXY_SECRET (secret).
 */
const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = new URL(env.ORIGIN);
    const upstream = new URL(url.pathname + url.search, origin);

    const headers = new Headers(request.headers);
    for (const name of [...headers.keys()]) if (name.startsWith('x-itv-') || HOP_BY_HOP.includes(name)) headers.delete(name);
    const ip = request.headers.get('cf-connecting-ip');
    if (ip) headers.set('x-itv-client-ip', ip);
    const country = request.cf?.country;
    if (country) headers.set('x-itv-client-country', country);
    headers.set('x-itv-edge-key', env.EDGE_PROXY_SECRET);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const res = await fetch(upstream, { method: request.method, headers, body: hasBody ? request.body : undefined, duplex: 'half', redirect: 'manual' });

    const location = res.headers.get('location');
    if (location) {
      const to = new URL(location, upstream);
      if (to.host === origin.host) {
        to.protocol = url.protocol;
        to.host = url.host;
        const out = new Response(res.body, res);
        out.headers.set('location', to.toString());
        return out;
      }
    }
    return res;
  },
};
