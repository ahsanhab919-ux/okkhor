import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-1 — A signed-out visitor sees the archive landing page.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-1 · A signed-out visitor sees the archive landing page", () => {
  test("shows the hero badge, heading and CTAs", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByText("The Illuminated Research Archive")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Where Scholarly Depth Meets/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Explore Library/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Learner Dashboard/ })).toBeVisible();
  });
});
