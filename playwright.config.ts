import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4300);

/** Runs against the real production bundle: `npm run build` first, then `npm run test:e2e`. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /(layout|solo)\.spec\.ts/ },
  ],
  webServer: {
    command: 'node apps/server/dist/main.js',
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    env: { NODE_ENV: 'production', PORT: String(port), DATABASE_URL: '', PGLITE_DIR: 'memory://', LOG_LEVEL: 'warn', MATCHMAKING_FILL_MS: '2500', RATE_LIMIT_SCALE: '50' },
  },
});
