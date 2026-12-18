import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-13 — The Bengali landing page shows Bengali copy.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-13 · The Bengali landing page shows Bengali copy", () => {
  test("renders /bn with Bengali lang attribute and Bengali hero copy", async ({ page }) => {
    await page.goto("/bn");

    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("body")).toContainText(/[\u0980-\u09FF]{3,}/);
  });
});
