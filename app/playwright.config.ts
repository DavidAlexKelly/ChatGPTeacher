import { defineConfig } from '@playwright/test'

// CHROME can name a browser already on this computer, instead of Playwright's own.
// Runs the real server in demo mode with a fresh database, serving the built app.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 4,
  use: { actionTimeout: 10_000, baseURL: 'http://127.0.0.1:8799', launchOptions: { executablePath: process.env.CHROME || undefined } },
  webServer: {
    command: 'rm -f test-results/e2e.db* && mkdir -p test-results && ../target/debug/club-server --demo --bind 127.0.0.1:8799 --db test-results/e2e.db --web-dir dist --lib-dir lib',
    url: 'http://127.0.0.1:8799/api/status',
    reuseExistingServer: false,
  },
})
