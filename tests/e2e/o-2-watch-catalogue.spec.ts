import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-2 — A visitor opens the Watch catalogue from the landing page.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-2 · A visitor opens the Watch catalogue from the landing page", () => {
  test("opens /archive with the Watch catalogue", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: /Explore Library/ }).click();

    await expect(page).toHaveURL(/\/archive$/);

    // The archive is Netflix-style: the hero is a featured monograph with no visible page-title
    // band. "Watch" survives only as the document's single accessible headline (the `HeroFrame`
    // `sr-only` contract in `watch-screen.tsx`), so assert it is present rather than visible.
    await expect(page.getByRole("heading", { name: "Watch", exact: true }).first()).toBeAttached();

    // The catalogue itself: the featured-monograph hero and the curated rails (use visible=true so
    // mobile viewports match the visible horizontal category chip instead of the hidden desktop sidebar).
    await expect(page.getByText("Featured Monograph").locator("visible=true").first()).toBeVisible();
    await expect(page.getByText("Free to Watch", { exact: true }).locator("visible=true").first()).toBeVisible();
  });
});
