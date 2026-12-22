import { defineConfig, devices } from '@playwright/test';
import { WEBGPU_ON_CPU } from './e2e-smoke/chromium-args';

/**
 * UI smoke suite: runs the Angular app against the in-repo mock API
 * (e2e-smoke/mock-api) — no backend, MongoDB or Docker needed.
 *
 *   npm run e2e:smoke
 *
 * Port 8080 taken, or a dev server already running against another API? Pick a free port and let
 * the test browser redirect the app's API origin to the mock:
 *
 *   MOCK_API_PORT=8095 MOCK_API_URL=http://localhost:8095 APP_API_URL=http://localhost:8081 npm run e2e:smoke
 */
const MOCK_API_PORT = Number(process.env['MOCK_API_PORT'] ?? 8080);

export default defineConfig({
  testDir: './e2e-smoke',
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 10_000 },

  use: {
    baseURL: 'http://localhost:4200',
    trace: 'off',
    screenshot: 'only-on-failure',
    // Optional: point at a pre-installed Chromium when it differs from Playwright's pinned build.
    // The new headless mode: the old headless shell loses WebGPU once a canvas is shown.
    channel: process.env['PW_CHROMIUM_PATH'] ? undefined : 'chromium',
    launchOptions: {
      executablePath: process.env['PW_CHROMIUM_PATH'] || undefined,
      // On a machine without graphics card the game shows its map with these: quick, and enough
      // for the rides that are not about the picture. painting.spec.ts has the picture drawn.
      args: WEBGPU_ON_CPU,
    },
  },

  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],

  webServer: [
    {
      command: `node e2e-smoke/mock-api/server.mjs --port ${MOCK_API_PORT}`,
      port: MOCK_API_PORT,
      reuseExistingServer: !process.env['CI'],
    },
    {
      command: 'npm start',
      url: 'http://localhost:4200',
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
  ],
});
