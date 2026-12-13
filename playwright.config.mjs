// Playwright config for the planner (P-18, device profiles from P-19).
// Locally only the Chromium projects run; WebKit (every browser on iPhone and iPad) runs in CI only.
import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;
// PW_PORT lets parallel chats each run the suite on their own server (shared 4173 broke each other's runs).
const PORT = Number(process.env.PW_PORT || 4173);

const browserProjects = [
  { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
  {
    name: 'android-360',
    use: {
      browserName: 'chromium', viewport: { width: 360, height: 780 }, deviceScaleFactor: 3,
      isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent,
    },
  },
  { name: 'iphone', use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } } },
  { name: 'ipad-portrait', use: { ...devices['iPad (gen 7)'], viewport: { width: 820, height: 1180 } } },
  { name: 'ipad-landscape', use: { ...devices['iPad (gen 7) landscape'], viewport: { width: 1180, height: 820 } } },
].map(p => ({ ...p, testIgnore: /live\.spec\.mjs/ }));

const engine = p => p.use.browserName || p.use.defaultBrowserType;

export default defineConfig({
  testDir: 'tests',
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    timezoneId: 'America/Denver',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    ...(CI ? browserProjects : browserProjects.filter(p => engine(p) === 'chromium')),
    // Real project, anon key, no browser: proves the public key reaches nothing.
    // No traces or screenshots: a failure must never put real responses into a public artifact.
    { name: 'live', testMatch: /live\.spec\.mjs/, use: { trace: 'off', screenshot: 'off', video: 'off' } },
  ],
  webServer: {
    command: 'node tests/serve.mjs',
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !CI,
    env: { PORT: String(PORT) },
  },
});
