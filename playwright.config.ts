import { defineConfig, devices } from '@playwright/test';

const live = process.env.E2E_LIVE === '1';
const webPort = process.env.E2E_WEB_PORT ?? '3000';
const apiPort = process.env.E2E_API_PORT ?? (live ? '4000' : '4010');
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${webPort}`;
const apiURL = process.env.E2E_API_URL ?? `http://127.0.0.1:${apiPort}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: live
    ? undefined
    : [
        {
          command: 'pnpm --filter @resolveai/api exec tsx e2e/mock-server.ts',
          url: `${apiURL}/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
          env: {
            ...process.env,
            E2E_API_PORT: apiPort,
            E2E_WEB_ORIGIN: `${baseURL},http://localhost:${webPort}`,
          },
        },
        {
          command: `pnpm --filter @resolveai/web exec next dev --port ${webPort} --hostname 127.0.0.1`,
          url: baseURL,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: {
            ...process.env,
            NEXT_PUBLIC_API_URL: apiURL,
          },
        },
      ],
});
