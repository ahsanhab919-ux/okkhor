import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-45 — Scholars directory loads publicly and /scholar-verify gates applications.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-45 · Scholars directory and verification gate", () => {
  test("renders /scholars and /scholar-verify publicly and gates application POST", async ({
    page,
    request,
  }) => {
    const scholarsRes = await page.goto("/scholars");
    expect(scholarsRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const verifyRes = await page.goto("/scholar-verify");
    expect(verifyRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const submitRes = await request.post("/api/verification/application", {
      data: { affiliation: "Test University", expertise: "Physics" },
    });
    expect([401, 403]).toContain(submitRes.status());
  });
});
