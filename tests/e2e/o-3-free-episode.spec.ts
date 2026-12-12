import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-3 — A visitor plays a free episode.
 *
 * Data-driven: targets the first catalogue card carrying the "Free to watch" chip rather than a
 * hard-coded episode id (ids differ per environment).
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-3 · A visitor plays a free episode", () => {
  test("opens a free episode with the player unlocked", async ({ page }) => {
    await page.goto("/archive");

    const freeCard = page.getByRole("article").filter({ hasText: "Free to watch" }).first();
    await expect(freeCard).toBeVisible();

    // F6: the showcase card's title is a real anchor stretched over the whole card, so the card
    // navigates like a link (its inner action buttons keep their own click handlers).
    const freeLink = freeCard.getByRole("link").first();
    await expect(freeLink).toHaveAttribute("href", /\/archive\/[0-9a-zA-Z-]+$/);
    await freeLink.click();
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);

    // The members-only gate must NOT be present on a free episode.
    await expect(page.getByText("This video is for members")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Save/ }).first()).toBeVisible();
  });
});
