import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

if (process.env.PLAYWRIGHT_BROWSERS_PATH === undefined &&
    existsSync(new URL('./node_modules/playwright-core/.local-browsers', import.meta.url))) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
}

export default defineConfig({
  testDir: './tests/browser',
  workers: 4,
  projects: [
    { name: 'desktop', testIgnore: '**/touch-gestures.spec.mjs',
      use: { browserName: 'chromium', viewport: { width: 1200, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'android-phone', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'ipad-portrait', use: { ...devices['iPad (gen 7)'], browserName: 'chromium' } },
    { name: 'android-tablet-landscape', use: { ...devices['Galaxy Tab S4 landscape'], browserName: 'chromium' } },
  ],
});
