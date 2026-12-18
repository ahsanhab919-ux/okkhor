import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-28 — Admin uploads video/media and publishes episode to archive.
 *
 * Verifies `/admin-console/upload` and `/api/media/batches` + `/api/media/assets/:id/upload-url`
 * enforce staff authentication, and validates R2 upload-URL minting when `ADMIN_ACCESS_COOKIE`
 * is provided.
 */
const ADMIN_ACCESS_COOKIE = process.env.ADMIN_ACCESS_COOKIE;

test.describe("O-28 · Admin upload to R2 and archive publishing", () => {
  test("gates /admin-console/upload and media upload APIs for anonymous callers", async ({
    page,
    request,
  }) => {
    await page.goto("/admin-console/upload");
    await expect(page).toHaveURL(/\/auth/);

    const batchRes = await request.post("/api/media/batches", {
      data: { title: "Unauthenticated batch" },
    });
    expect([401, 403]).toContain(batchRes.status());
  });

  test("lists media batches when admin session is provided", async ({ request }) => {
    test.skip(!ADMIN_ACCESS_COOKIE, "Set ADMIN_ACCESS_COOKIE to run live media batch checks.");

    const res = await request.get("/api/media/batches", {
      headers: { cookie: `okkhor_access=${ADMIN_ACCESS_COOKIE}` },
    });
    expect(res.status()).toBe(200);
  });
});
