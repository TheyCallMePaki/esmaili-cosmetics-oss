import { defineConfig, devices } from "@playwright/test"

const chromium = {
  browserName: "chromium" as const,
  ...(process.env.CI ? {} : { channel: "chrome" as const }),
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  // Locally one worker: parallel cold `next dev` compiles starve this two-CPU machine.
  workers: process.env.CI ? undefined : 1,
  timeout: 60_000,
  // `next dev` compiles each route and error boundary on first use, which takes
  // longer than the default five-second assertion window on this machine.
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], ...chromium },
    },
    {
      name: "small-phone",
      use: { ...devices["iPhone SE"], ...chromium },
    },
  ],
  // Browser tests read a fixture catalog API instead of a seeded Medusa database.
  webServer: [
    {
      command: "node tests/e2e/fixtures/catalog-backend.mjs",
      env: { CATALOG_FIXTURE_PORT: "9100", CATALOG_FIXTURE_KEY: "pk_e2e_fixture" },
      url: "http://127.0.0.1:9100/health",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: "pnpm --dir apps/storefront dev --hostname 127.0.0.1 --port 3000",
      env: {
        NEXT_PUBLIC_MEDUSA_BACKEND_URL: "http://127.0.0.1:9100",
        MEDUSA_PUBLISHABLE_KEY: "pk_e2e_fixture",
      },
      url: "http://127.0.0.1:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
