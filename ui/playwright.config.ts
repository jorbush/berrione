import { defineConfig, devices } from '@playwright/test';

const E2E_PORT = process.env.E2E_SERVER_PORT ?? '14321';
const E2E_API_URL = `http://127.0.0.1:${E2E_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command:
        'cargo run --manifest-path ../Cargo.toml -p berrione-desktop --features e2e-server --bin berrione-e2e-server',
      url: `${E2E_API_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        ...process.env,
        E2E_SERVER_PORT: E2E_PORT,
      },
    },
    {
      command: 'pnpm dev --host 127.0.0.1 --port 5173',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...process.env,
        VITE_E2E_API_URL: E2E_API_URL,
      },
    },
  ],
});
