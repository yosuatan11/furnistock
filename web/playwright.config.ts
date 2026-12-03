import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 15_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:18080',
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command:
      'rm -f /tmp/furnistock-e2e.db* && FURNISTOCK_DB=/tmp/furnistock-e2e.db FURNISTOCK_ADDR=127.0.0.1:18080 ../furnistock',
    url: 'http://127.0.0.1:18080/api/health',
    reuseExistingServer: false,
    timeout: 15_000,
  },
})
