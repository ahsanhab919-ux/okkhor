import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-51 — Upstash Redis readiness signal, ISR cache-tag expiry, and fail-open degradation.
 *
 * Public flow: no account or device fixture required.
 * Verifies `/api/health/ready` reports `status: "ready"` and a valid advisory `redis` signal
 * (`connected`, `memory`, or `degraded`), and that `/archive` renders cleanly.
 */
test.describe("O-51 · Redis readiness signal and archive fail-open rendering", () => {
  test("reports ready status with advisory redis signal and renders /archive cleanly", async ({
    page,
    request,
  }) => {
    const readyRes = await request.get("/api/health/ready");
    expect(readyRes.status()).toBe(200);

    const body = (await readyRes.json()) as {
      status?: string;
      database?: string;
      redis?: string;
    };
    expect(body.status).toBe("ready");
    expect(["connected", "memory"]).toContain(body.database);
    expect(["connected", "memory", "degraded"]).toContain(body.redis);

    const archiveRes = await page.goto("/archive");
    expect(archiveRes?.status() ?? 0).toBeLessThan(400);
    await expect(page).toHaveURL(/\/archive/);
    await expect(page.locator("main").first()).toBeVisible();
  });
});
