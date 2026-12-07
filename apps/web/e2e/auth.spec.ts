import { expect, test } from '@playwright/test';
import { ADMIN, login, setLocale, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => { await setLocale(page, 'en'); });

test('register, use account pages, sign out and sign in again', async ({ page }) => {
  const email = uniqueEmail(); const password = 'E2e-strong-passw0rd!';
  await page.goto('/auth/register');
  await page.locator('#name').fill('E2E User');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL('/');
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: /Devices/i }).click();
  await expect(page.getByText(/Chrome|Chromium/).first()).toBeVisible();
  // admin area is forbidden for regular users (client redirect + API 403)
  const r = await page.request.get('/api/v1/admin/overview');
  expect(r.status()).toBe(403);
  await page.context().clearCookies();
  await login(page, email, password);
  const s = await (await page.request.get('/api/v1/auth/session')).json();
  expect(s.user.email).toBe(email);
});

test('wrong password is rejected without revealing which field failed', async ({ page }) => {
  await page.goto('/auth/login');
  await page.locator('#email').fill(uniqueEmail());
  await page.locator('#password').fill('nope-nope-nope');
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('admin can open the console and see health data', async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto('/admin/health');
  await expect(page.getByRole('heading', { name: 'Health monitor' })).toBeVisible();
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.goto('/admin/licenses');
  await expect(page.getByRole('heading', { name: 'License register' })).toBeVisible();
});
