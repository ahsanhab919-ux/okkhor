import { test, expect } from "@playwright/test";

import {
  BASE_URL,
  MEMBER_DEVICE_TOKEN,
  MEMBER_EMAIL,
  MEMBER_PASSWORD,
  MEMBER_SKIP_REASON,
  seedTrustedDevice,
} from "./support/member";

/**
 * TestFarm case O-30 — Authentication lifecycle works end-to-end (sign in, session, protected
 * routes, sign out).
 *
 * Uses plain `@playwright/test` (not the worker-shared member fixture) because it calls
 * `/api/auth/logout` and must not revoke the shared worker session for other `@member` tests.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-30 · Authentication lifecycle works end-to-end @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("signs in, visits protected routes, and signs out cleanly", async ({ page }) => {
    await seedTrustedDevice(page);
    await page.goto("/auth");

    const loginRes = await page.request.post("/api/auth/login", {
      data: { email: MEMBER_EMAIL, password: MEMBER_PASSWORD },
      headers: {
        origin: BASE_URL,
        "sec-fetch-site": "same-origin",
      },
    });
    expect(loginRes.status()).toBe(200);

    await page.goto("/home");
    await expect(page).toHaveURL(/\/home/);

    const sessionRes = await page.evaluate(async () => {
      const res = await fetch("/api/auth/session", { credentials: "include" });
      return res.status;
    });
    expect(sessionRes).toBe(200);

    await page.goto("/library");
    await expect(page.getByRole("heading", { name: "My Library" })).toBeVisible();

    const logoutStatus = await page.evaluate(async () => {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      return res.status;
    });
    expect(logoutStatus).toBeLessThan(400);

    await page.goto("/home");
    await expect(page).toHaveURL(/\/auth/);
  });
});
