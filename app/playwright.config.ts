import { defineConfig } from '@playwright/test'

// Runs the real server in demo mode with a fresh database, serving the built app.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  workers: 1,
  use: { actionTimeout: 8_000, baseURL: 'http://127.0.0.1:8799' },
  webServer: {
    command: 'rm -f test-results/e2e.db* && mkdir -p test-results && ../target/debug/club-server --demo --bind 127.0.0.1:8799 --db test-results/e2e.db --web-dir dist',
    url: 'http://127.0.0.1:8799/api/status',
    reuseExistingServer: false,
  },
})
