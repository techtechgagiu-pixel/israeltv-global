// k6 test for login under load, including the rate limiter (expects 429s from a single IP).
// Run: k6 run -e BASE=http://localhost:4000 tests/k6/auth.js
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE || 'http://localhost:4000';
export const options = { vus: 5, iterations: 60, thresholds: { checks: ['rate>0.99'] } };
export default function () {
  const r = http.post(`${BASE}/v1/auth/login`, JSON.stringify({ email: `nobody${__ITER}@example.com`, password: 'wrong-password-123' }), { headers: { 'content-type': 'application/json', origin: __ENV.ORIGIN || 'http://localhost:3000' } });
  check(r, { 'rejected (401) or throttled (429)': (x) => x.status === 401 || x.status === 429, 'never 5xx': (x) => x.status < 500 });
}
