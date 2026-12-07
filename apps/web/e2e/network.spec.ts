import { expect, test } from '@playwright/test';
import { externalMedia, setLocale } from './helpers';

test.beforeEach(async ({ page }) => { await setLocale(page, 'en'); });

test('offline banner appears when the network drops and clears on reconnect', async ({ page, context }) => {
  await page.goto('/');
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: /offline/i })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: /offline/i })).toHaveCount(0);
});

test('live stream still starts on a throttled ~3G connection', async ({ page }) => {
  test.skip(!externalMedia, 'external demo media unreachable');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await page.goto('/watch/demo-live');
  await expect(page.getByTestId('video-player')).toHaveAttribute('data-status', 'playing', { timeout: 60_000 });
});

test('player recovers after a temporary network loss', async ({ page, context }) => {
  test.skip(!externalMedia, 'external demo media unreachable');
  await page.goto('/watch/demo-live');
  await expect(page.getByTestId('video-player')).toHaveAttribute('data-status', 'playing', { timeout: 45_000 });
  await context.setOffline(true);
  await page.waitForTimeout(4000);
  await context.setOffline(false);
  await expect(page.getByTestId('video-player')).toHaveAttribute('data-status', 'playing', { timeout: 45_000 });
});
