// k6 load test for the public read path (home, channels, EPG, channel detail).
// Run: k6 run -e BASE=http://localhost:4000 tests/k6/catalog.js
// Never point this at infrastructure you do not own.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE || 'http://localhost:4000';
export const options = {
  scenarios: {
    browse: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '30s', target: Number(__ENV.VUS || 50) }, { duration: '1m', target: Number(__ENV.VUS || 50) }, { duration: '15s', target: 0 }] },
  },
  thresholds: { http_req_failed: ['rate<0.01'], 'http_req_duration{name:home}': ['p(95)<300'], 'http_req_duration{name:channels}': ['p(95)<300'], 'http_req_duration{name:epg}': ['p(95)<500'] },
};
const SLUGS = ['demo-live', 'demo-sintel', 'kan-11', 'i24news-en', 'keshet-12'];
// x-test-ip spreads virtual users over distinct IPs; it is honoured only when the API runs with NODE_ENV=test.
const headers = () => ({ 'x-test-ip': `10.${__VU % 250}.${Math.floor(__ITER / 250) % 250}.${__ITER % 250}` });
export default function () {
  const h = { headers: headers() };
  check(http.get(`${BASE}/v1/home`, { ...h, tags: { name: 'home' } }), { 'home 200': (r) => r.status === 200 });
  check(http.get(`${BASE}/v1/channels`, { ...h, tags: { name: 'channels' } }), { 'channels 200': (r) => r.status === 200 });
  const slug = SLUGS[Math.floor(Math.random() * SLUGS.length)];
  check(http.get(`${BASE}/v1/channels/${slug}`, { ...h, tags: { name: 'channel' } }), { 'channel 200': (r) => r.status === 200 });
  const from = new Date().toISOString();
  const to = new Date(Date.now() + 6 * 3600e3).toISOString();
  check(http.get(`${BASE}/v1/epg?from=${from}&to=${to}`, { ...h, tags: { name: 'epg' } }), { 'epg 200': (r) => r.status === 200 });
  sleep(1);
}
