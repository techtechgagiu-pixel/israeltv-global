import { expect, type Page } from '@playwright/test';
export const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? process.env.SEED_ADMIN_EMAIL ?? 'admin@israeltv.local', password: process.env.E2E_ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe-Admin-2026!' };
/** Public demo streams live on storage.googleapis.com; set E2E_NO_EXTERNAL_MEDIA=1 where that host is unreachable. */
export const externalMedia = !process.env.E2E_NO_EXTERNAL_MEDIA;
export async function setLocale(page: Page, locale: string) {
  await page.context().addCookies([{ name: 'itv_locale', value: locale, url: page.url().startsWith('http') ? page.url() : (process.env.E2E_BASE_URL ?? 'http://localhost:3000') }]);
}
export async function login(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL((u) => !u.pathname.startsWith('/auth'));
}
export const uniqueEmail = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
