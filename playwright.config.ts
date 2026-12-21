import { defineConfig, devices } from "@playwright/test";
import { withPostman } from "postman-playwright";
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
 *   `npm run dev` (the same dev server the playbook uses), which needs no build; under `npm run dev`
 *   default workers are capped at 2 so parallel workers do not stampede Next.js's on-demand route
 *   compiler. For fast parallel local runs (`--workers=4`) against precompiled routes, use
 *   `npm run test:e2e:local` (or set `PLAYWRIGHT_WEBSERVER_COMMAND="npm run start"` after
 *   `npm run build`). Outside CI an already-running server on that origin is reused, so a
 *   developer's own `npm run dev` is left alone.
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
    }
    catch {
        return false;
    }
}
const webServerCommand = process.env.PLAYWRIGHT_WEBSERVER_COMMAND ?? "npm run dev";
const webServer = isLocalOrigin(BASE_URL)
    ? {
        command: webServerCommand,
        // Poll the lightweight health endpoint so Playwright does not trigger a cold `/` SSR compile
        // just to detect server boot.
        url: `${BASE_URL.replace(/\/$/, "")}/api/health`,
        // Reuse a server the developer already has running (their `npm run dev`); in CI a stale server
        // must never be trusted, so always start a fresh one.
        reuseExistingServer: !process.env.CI,
        // A cold standalone start after `npm run build` is slow; two minutes is a ceiling, not an
        // expectation.
        timeout: 120000,
        // The standalone server reads `PORT`; keep it in step with the target origin.
        env: { PORT: new URL(BASE_URL).port || "3000" },
    }
    : undefined;
const isLocalDevServer = Boolean(webServer) &&
    !webServerCommand.includes("start") &&
    !webServerCommand.includes("server.js");
export default withPostman(defineConfig({
    testDir: "./tests/e2e",
    globalSetup: "./tests/e2e/global-setup.ts",
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 1 : isLocalDevServer ? 2 : undefined,
    reporter: [
        ["list"],
        ["html", { open: "never" }],
        ["json", { outputFile: "test-results/results.json" }],
    ],
    use: {
        baseURL: BASE_URL,
        extraHTTPHeaders: isLocalOrigin(BASE_URL) ? { "x-real-ip": "127.0.0.1" } : undefined,
        screenshot: "only-on-failure",
        video: "off",
    },
    webServer,
    projects: [
        {
            name: "chromium",
            use: { ...devices["Desktop Chrome"] },
        },
        { name: "firefox", use: { ...devices["Desktop Firefox"] } },
        { name: "webkit", use: { ...devices["Desktop Safari"] } },
        { name: "Mobile Chrome", use: { ...devices["Pixel 5"] } },
        { name: "Mobile Safari", use: { ...devices["iPhone 13"] } },
    ],
}));
