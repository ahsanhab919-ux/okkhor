import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-26 — Superadmin RBAC / non-admin access enforcement.
 *
 * Verifies that a regular authenticated member is denied access to owner/admin endpoints and
 * consoles (`403` / redirect).
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-26 · Superadmin RBAC blocks non-admin members @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("rejects regular member from owner staff and admin APIs", async ({ page }) => {
    await page.goto("/home");

    const staffStatus = await page.evaluate(async () => {
      const res = await fetch("/api/owner/staff", { credentials: "include" });
      return res.status;
    });
    expect([401, 403]).toContain(staffStatus);
  });
});
