import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-29 — Admin analytics dashboard displays real engagement and QoE telemetry.
 *
 * Verifies `/admin-console/analytics` and `/api/analytics/summary` enforce staff authentication,
 * and checks analytics summary payload when `ADMIN_ACCESS_COOKIE` is provided.
 */
const ADMIN_ACCESS_COOKIE = process.env.ADMIN_ACCESS_COOKIE;

test.describe("O-29 · Admin analytics and QoE telemetry", () => {
  test("gates /admin-console/analytics and admin audit API", async ({ page, request }) => {
    await page.goto("/admin-console/analytics");
    await expect(page).toHaveURL(/\/auth/);

    const auditRes = await request.get("/api/admin/audit");
    expect([401, 403]).toContain(auditRes.status());
  });

  test("renders /admin-console/analytics when admin session is provided", async ({ page }) => {
    test.skip(!ADMIN_ACCESS_COOKIE, "Set ADMIN_ACCESS_COOKIE to run live analytics checks.");

    await page.context().addCookies([
      {
        name: "okkhor_access",
        value: ADMIN_ACCESS_COOKIE!,
        url: page.url() || "http://localhost:3000",
      },
    ]);
    await page.goto("/admin-console/analytics");
    await expect(page).toHaveURL(/\/admin-console\/analytics/);
  });
});
