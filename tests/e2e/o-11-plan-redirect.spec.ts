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
    await expect(page).toHaveURL(/\/auth\?.*next=%2Faccount%2Fplan/);
  });
});
