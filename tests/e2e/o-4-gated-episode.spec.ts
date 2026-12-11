import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-4 — A members-only episode is gated for a signed-out visitor.
 *
 * Data-driven: targets the first catalogue card WITHOUT the "Free to watch" chip. The episode
 * named in the original case does not exist on QA, so no title is hard-coded.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-4 · A members-only episode is gated for a signed-out visitor", () => {
  test("shows the members gate and the sign-in link", async ({ page }) => {
    await page.goto("/archive");

    const gatedCard = page.getByRole("article").filter({ hasNotText: "Free to watch" }).first();
    await expect(gatedCard).toBeVisible();

    // The showcase card is a clickable <article> (role=article) that routes to /archive/<id>;
    // it exposes no anchor, so the card itself is the navigation target.
    await gatedCard.click();
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);

    await expect(page.getByText("This video is for members")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to watch" })).toBeVisible();
  });
});
