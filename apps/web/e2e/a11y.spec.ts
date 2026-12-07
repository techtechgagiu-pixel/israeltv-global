import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setLocale } from './helpers';

for (const [locale, path] of [['en', '/'], ['he', '/'], ['en', '/guide'], ['en', '/plans'], ['en', '/auth/login'], ['ar', '/auth/register'], ['en', '/watch/kan-11'], ['en', '/legal/sources']] as const) {
  test(`no serious axe violations: ${locale} ${path}`, async ({ page }) => {
    await setLocale(page, locale);
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
}

test('keyboard users can skip to content', async ({ page }) => {
  await setLocale(page, 'en');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /skip/i })).toBeFocused();
});
