import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173/',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm exec -- vite preview --host 127.0.0.1 --port 4174 --strictPort',
      cwd: './apps/admin',
      url: 'http://127.0.0.1:4174/',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
})
