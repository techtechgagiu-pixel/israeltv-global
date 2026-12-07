import { expect, test } from '@playwright/test';
import { externalMedia, setLocale } from './helpers';

test.beforeEach(async ({ page }) => { await setLocale(page, 'en'); });

test('home renders rails with channel cards', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('channel-card').first()).toBeVisible();
  expect(await page.getByTestId('channel-card').count()).toBeGreaterThan(5);
});

test('Hebrew switches the document to RTL with translated navigation', async ({ page }) => {
  await setLocale(page, 'he');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.getByRole('link', { name: 'לוח שידורים' }).first()).toBeVisible();
});

test('language menu changes the UI language', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('lang-switch').click();
  await page.getByRole('menuitem', { name: 'Română' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
  await expect(page.getByRole('link', { name: 'Ghid TV' }).first()).toBeVisible();
});

test('unlicensed channel shows the license-required state, never a player', async ({ page }) => {
  await page.goto('/watch/kan-11');
  await expect(page.getByTestId('unavailable')).toHaveAttribute('data-status', 'license_required');
  await expect(page.getByTestId('video-player')).toHaveCount(0);
});

test('premium-only demo asks guests for a plan', async ({ page }) => {
  await page.goto('/watch/demo-tears-of-steel');
  await expect(page.getByTestId('unavailable')).toHaveAttribute('data-status', 'plan_required');
});

test.describe('playback', () => {
  test.skip(!externalMedia, 'external demo media unreachable');
  for (const slug of ['demo-live', 'demo-multiaudio', 'demo-sintel']) {
    test(`${slug} reaches playing with decoded video`, async ({ page }) => {
      await page.goto(`/watch/${slug}`);
      await expect(page.getByTestId('video-player')).toHaveAttribute('data-status', 'playing', { timeout: 45_000 });
      await expect.poll(() => page.evaluate(() => document.querySelector('video')?.videoWidth ?? 0)).toBeGreaterThan(0);
    });
  }
});

test('EPG guide lists programmes for demo channels', async ({ page }) => {
  await page.goto('/guide');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/Demo/).first()).toBeVisible();
});

test('search finds channels', async ({ page }) => {
  await page.goto('/search?q=i24');
  await expect(page.getByText(/i24NEWS/i).first()).toBeVisible();
});

test('security headers are present', async ({ request }) => {
  const r = await request.get('/');
  expect(r.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(r.headers()['x-content-type-options']).toBe('nosniff');
});

test('internal API endpoints are not reachable through the web proxy', async ({ request }) => {
  for (const path of ['/api/metrics', '/api/docs', '/api/readyz', '/api/healthz']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  expect((await request.get('/api/v1/channels')).status()).toBe(200);
});
