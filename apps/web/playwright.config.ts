import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
// Set PW_CHROMIUM_PATH to use a system Chromium (e.g. /opt/pw-browsers/chromium) instead of Playwright's download.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL, trace: 'off', launchOptions: { executablePath, args: ['--autoplay-policy=no-user-gesture-required'] } },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } }, testIgnore: /responsive\.spec/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /responsive\.spec/ },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : [
    { command: 'pnpm --filter @israeltv/api dev', url: 'http://localhost:4000/healthz', reuseExistingServer: true, timeout: 120_000 },
    { command: 'pnpm --filter @israeltv/web dev', url: baseURL, reuseExistingServer: true, timeout: 180_000 },
  ],
});
