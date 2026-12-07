import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { sql } from 'drizzle-orm';
import { buildApp } from '../src/app';
import { db, schema } from '../src/db/client';
import { seed } from '../src/db/seed';
import { hashPassword } from '../src/modules/auth';

export const ORIGIN = 'http://localhost:3000';
let app: FastifyInstance | null = null;

export async function setup() {
  await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await seed({ withAdmin: false });
  app = await buildApp();
  await app.ready();
  return app;
}

export class Client {
  cookies = new Map<string, string>();
  csrf: string | null = null;
  profileId: string | null = null;
  constructor(public app: FastifyInstance, public ip = `10.0.0.${Math.floor(Math.random() * 250) + 1}`) {}
  async req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<LightMyRequestResponse> {
    const h: Record<string, string> = { origin: ORIGIN, 'x-test-ip': this.ip, ...headers };
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (this.csrf && method !== 'GET') h['x-csrf-token'] = this.csrf;
    if (this.profileId) h['x-profile-id'] = this.profileId;
    const res = await this.app.inject({ method: method as 'GET', url, payload: body as never, headers: h });
    for (const c of res.cookies) { if (c.value) this.cookies.set(c.name, c.value); else this.cookies.delete(c.name); }
    if (res.headers['content-type']?.toString().includes('json')) {
      const j = res.json() as { csrfToken?: string };
      if (j && typeof j === 'object' && 'csrfToken' in j && j.csrfToken) this.csrf = j.csrfToken;
    }
    return res;
  }
  get = (u: string) => this.req('GET', u);
  post = (u: string, b?: unknown, h?: Record<string, string>) => this.req('POST', u, b ?? {}, h);
  patch = (u: string, b?: unknown) => this.req('PATCH', u, b ?? {});
  put = (u: string, b?: unknown) => this.req('PUT', u, b ?? {});
  del = (u: string) => this.req('DELETE', u);
}

let n = 0;
export async function registerUser(app: FastifyInstance, role?: typeof schema.users.$inferSelect['role']) {
  const c = new Client(app);
  const email = `user${Date.now()}${n++}@example.com`;
  const r = await c.post('/v1/auth/register', { email, password: 'Sup3r-secret-pass', displayName: 'Test' });
  if (r.statusCode !== 201) throw new Error(`register failed ${r.statusCode} ${r.body}`);
  const id = (r.json() as { user: { id: string } }).user.id;
  if (role) await db.update(schema.users).set({ role }).where(sql`id = ${id}`);
  return { c, email, id, password: 'Sup3r-secret-pass' };
}
export { hashPassword };
