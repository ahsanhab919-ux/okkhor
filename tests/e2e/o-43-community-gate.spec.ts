import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-43 — Community threads allow public reading and gate writes on sign-in.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-43 · Community browse and write gate", () => {
  test("renders /community publicly and rejects anonymous thread creation", async ({
    page,
    request,
  }) => {
    const pageRes = await page.goto("/community");
    expect(pageRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const postRes = await request.post("/api/community/threads", {
      data: { title: "Anonymous thread", body: "Should be rejected", category: "General" },
    });
    expect([401, 403]).toContain(postRes.status());
  });
});
