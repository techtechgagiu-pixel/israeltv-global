import { expect, test } from '@playwright/test';
import { setLocale } from './helpers';

for (const path of ['/', '/guide', '/plans', '/watch/kan-11', '/auth/login']) {
  test(`no horizontal overflow on mobile: ${path}`, async ({ page }) => {
    await setLocale(page, 'he');
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}
