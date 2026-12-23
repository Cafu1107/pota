import { defineConfig, devices } from '@playwright/test';

// Browser tests on the built app with recorded answers (tests/e2e/fixtures); no source is contacted.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4190',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    // The service worker would answer before the recorded files can.
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4190 --strictPort',
    url: 'http://localhost:4190',
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
  },
});
