// k6 smoke for the SSE endpoint: many concurrent subscribers receive the hello event.
import http from 'k6/http';
import { check } from 'k6';
const BASE = __ENV.BASE || 'http://localhost:4000';
export const options = { vus: Number(__ENV.VUS || 100), duration: '30s' };
export default function () {
  const r = http.get(`${BASE}/v1/events`, { timeout: '3s', headers: { 'x-test-ip': `10.9.${__VU % 250}.${__ITER % 250}` } });
  check(r, { 'stream opened with hello': (x) => (x.body || '').includes('event: hello') });
}
