import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-2 — A visitor opens the Watch catalogue from the landing page.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-2 · A visitor opens the Watch catalogue from the landing page", () => {
  test("opens /archive with the Watch heading and the archive index", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: /Explore Library/ }).click();

    await expect(page).toHaveURL(/\/archive$/);
    await expect(page.getByRole("heading", { name: "Watch", exact: true }).first()).toBeVisible();

    // Sidebar index + filter chips.
    await expect(page.getByText("Archive Index")).toBeVisible();
    await expect(page.getByText("Free to Watch", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("New Releases", { exact: true }).first()).toBeVisible();

    // Catalogue lead paragraph.
    await expect(
      page.getByText("Research-paper-backed video explainers", { exact: false }).first(),
    ).toBeVisible();
  });
});
