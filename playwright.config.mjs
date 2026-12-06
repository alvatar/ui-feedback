import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

if (process.env.PLAYWRIGHT_BROWSERS_PATH === undefined &&
    existsSync(new URL('./node_modules/playwright-core/.local-browsers', import.meta.url))) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
}

export default defineConfig({
  testDir: './tests/browser',
  workers: 4,
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1200, height: 900 } } },
    { name: 'phone', use: { browserName: 'chromium', viewport: { width: 390, height: 780 },
      hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
});
