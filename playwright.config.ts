import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration for the Okkhor end-to-end suite.
 *
 * Target selection
 * ----------------
 * `OKKHOR_BASE_URL` selects the target:
 *
 * - A hosted origin (CI sets it to `https://qa.okkhor.io` or `https://okkhor.io` after a deploy) —
 *   the suite runs against that origin and Playwright starts nothing.
 * - A local origin (`http://localhost:3000` — the recipe in `docs/qa/testing-playbook.md`),
 *   Playwright starts the app itself rather than requiring a hand-started server. It defaults to
 *   `npm run dev` (the same dev server the playbook uses), which needs no build. To validate a built
 *   artifact instead, set `PLAYWRIGHT_WEBSERVER_COMMAND="npm run start"`: that runs the
 *   `output: "standalone"` build via `scripts/start-standalone.mjs`, so run `npm run build` first and
 *   provide the production notification-delivery env (`NOTIFICATION_EMAIL_WEBHOOK_URL` or
 *   `NOTIFICATION_SMS_WEBHOOK_URL`), which the standalone boot requires under `NODE_ENV=production`.
 *   Outside CI an already-running server on that origin is reused, so a developer's own `npm run dev`
 *   is left alone.
 * - Unset — falls back to the hosted QA origin.
 *
 * The JSON reporter writes `test-results/results.json`, which TestFarm's
 * `report_playwright_run` flow consumes; the list and html reporters are for humans. Both
 * `playwright-report/` and `test-results/` are git-ignored.
 */
const BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io";

/** True when the target origin is this machine, so Playwright should start the server itself. */
function isLocalOrigin(raw: string): boolean {
  try {
    const { hostname } = new URL(raw);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

const webServer = isLocalOrigin(BASE_URL)
  ? {
      command: process.env.PLAYWRIGHT_WEBSERVER_COMMAND ?? "npm run dev",
      url: BASE_URL,
      // Reuse a server the developer already has running (their `npm run dev`); in CI a stale server
      // must never be trusted, so always start a fresh one.
      reuseExistingServer: !process.env.CI,
      // A cold standalone start after `npm run build` is slow; two minutes is a ceiling, not an
      // expectation.
      timeout: 120_000,
      // The standalone server reads `PORT`; keep it in step with the target origin.
      env: { PORT: new URL(BASE_URL).port || "3000" },
    }
  : undefined;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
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
  webServer,
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
