/* IsraelTV Global service worker.
 * - App shell & static assets: stale-while-revalidate
 * - API GETs (channels/EPG): network-first with cache fallback (offline guide)
 * - Video manifests/segments: NEVER cached or intercepted (live, rights-managed)
 */
const VERSION = 'v1';
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const PRECACHE = ['/', '/offline.html', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // media CDNs, YouTube: untouched
  if (/\.(m3u8|mpd|ts|m4s|mp4|aac)$/.test(url.pathname) || url.pathname.startsWith('/api/v1/events')) return;
  if (url.pathname.startsWith('/api/v1/channels') || url.pathname.startsWith('/api/v1/epg') || url.pathname.startsWith('/api/v1/home')) {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); if (res.ok) caches.open(DATA).then((c) => c.put(req, copy)); return res; }).catch(() => caches.match(req)));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(req).then((r) => r || caches.match('/offline.html'))));
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'notify' && self.registration.showNotification) self.registration.showNotification(e.data.title, { body: e.data.body, icon: '/icons/icon-192.png', tag: e.data.tag });
});
