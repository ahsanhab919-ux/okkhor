import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-11 — A signed-out visitor is redirected from the plan page to sign in.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-11 · A signed-out visitor is redirected from the plan page to sign in", () => {
  test("redirects /account/plan to /auth with the next destination", async ({ page }) => {
    await page.goto("/account/plan");

    await expect(page.getByRole("heading", { name: "Sign In to Okkhor" })).toBeVisible();
    // The gate carries the requested locale through to `next` (locale continuity), so the plan
    // destination is locale-prefixed (`/en/account/plan`), matching
    // tests/unit/gateway/auth-gate-filter.test.ts.
    await expect(page).toHaveURL(/\/auth\?.*next=%2F(?:en|bn)%2Faccount%2Fplan/);
  });
});
