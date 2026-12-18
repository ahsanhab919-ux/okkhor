import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-49 — Account welcome handles failed payment alert and retry link.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-49 · Account welcome payment outcome states @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("renders role=alert and retry CTA to /account/plan on ?status=failed", async ({ page }) => {
    await page.goto("/account/welcome?status=failed");

    await expect(page.locator('section[role="alert"]')).toBeVisible();
    await expect(page.locator('a[href*="/account/plan"]').first()).toBeVisible();
  });
});
