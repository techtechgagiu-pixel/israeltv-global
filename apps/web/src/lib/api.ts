'use client';
import { usePrefs } from '@/stores/prefs';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
let csrfToken: string | null = null;
export const setCsrf = (t: string | null) => { csrfToken = t; };

/** All calls go through the same-origin /api rewrite → first-party HttpOnly cookies. */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) { headers.set('content-type', 'application/json'); init.body = JSON.stringify(init.json); }
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && csrfToken) headers.set('x-csrf-token', csrfToken);
  const pid = usePrefs.getState().profileId;
  if (pid) headers.set('x-profile-id', pid);
  const res = await fetch(`/api${path}`, { ...init, method, headers, credentials: 'same-origin' });
  const ct = res.headers.get('content-type') ?? '';
  const body = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const b = body as { error?: string; message?: string };
    throw new ApiError(res.status, b?.error ?? 'error', b?.message ?? res.statusText);
  }
  if (body && typeof body === 'object' && 'csrfToken' in body && (body as { csrfToken?: string }).csrfToken) setCsrf((body as { csrfToken: string }).csrfToken);
  return body as T;
}
