import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Ports of their own, so a dev server already open on 5173/8080 is never touched.
// E2E_WEB_PORT and E2E_SERVER_PORT give another run its own ports, as one session runs beside another.
const WEB_PORT = process.env.E2E_WEB_PORT ?? '5199';
export const WEB = `http://localhost:${WEB_PORT}`;
import { SERVER } from './server';
export { SERVER };
// Every run starts the server on an empty folder.
const data = mkdtempSync(join(tmpdir(), 'scrawl-e2e-'));

export default defineConfig({
  testDir: 'tests',
  globalSetup: './global-setup.ts',
  outputDir: 'results',
  reporter: [['list'], ['html', { outputFolder: 'report', open: 'never' }]],
  fullyParallel: true,
  retries: 0,
  use: {
    baseURL: WEB,
    // The Edge on this computer, the Chrome on GitHub's runner: no browser to download.
    channel: process.env.E2E_CHANNEL ?? 'msedge',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    // An iPhone's size and touch, with Edge's own user agent: the app knows a phone by its touch and
    // size, and the editor, told it is an iPhone, takes keys as iOS sends them, which Chromium does not.
    // How iOS types is tried on an iPhone itself.
    {
      name: 'phone',
      use: { viewport: devices['iPhone 15'].viewport, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: `pnpm --filter @scrawlnotes/web exec vite --port ${WEB_PORT} --strictPort`,
      url: WEB,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    // E2E_SERVER_STARTED: a server started apart, on E2E_SERVER_PORT, as the image with LiveKit for calls on a computer that has no LiveKit of its own.
    ...(process.env.E2E_SERVER_STARTED ? [] : [{
      command: 'pnpm --filter @scrawlnotes/server exec node scripts/build.mjs && node ../apps/server/dist/server.mjs',
      url: `${SERVER}/`,
      env: { PORT: new URL(SERVER).port, SCRAWL_DATA: data, SCRAWL_APP_URL: WEB },
      reuseExistingServer: false,
      timeout: 120_000,
    }]),
  ],
});
