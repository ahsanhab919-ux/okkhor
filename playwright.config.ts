import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration for the Okkhor end-to-end suite.
 *
 * Target: the public QA environment by default. Override with `OKKHOR_BASE_URL`
 * when running against another environment (for example a local `npm run dev`
 * at http://localhost:3000).
 *
 * The JSON reporter writes `test-results/results.json`, which TestFarm's
 * `report_playwright_run` flow consumes; the list and html reporters are for
 * humans. Both `playwright-report/` and `test-results/` are git-ignored.
 */
const BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ["list"],
    ["html", { open: "never" }],
    ["json", { outputFile: "test-results/results.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
