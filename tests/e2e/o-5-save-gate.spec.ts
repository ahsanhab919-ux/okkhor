import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-5 — A signed-out visitor is asked to sign in before saving an episode.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-5 · A signed-out visitor is asked to sign in before saving", () => {
  test("shows the sign-in prompt when Save is pressed", async ({ page }) => {
    await page.goto("/archive");

    // F9: the card body opens the Quick Preview dialog now, so reach the episode page from the
    // card's own play affordance.
    await page
      .getByRole("article")
      .first()
      .getByRole("button", { name: /^(Watch|Resume) / })
      .first()
      .click();
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);

    // The button's accessible name is "bookmark_add Save" (the Material Symbols ligature text is
    // part of the name), so match on the trailing "Save" rather than an exact name.
    const save = page.getByRole("button", { name: /Save$/ });
    await save.click();

    await expect(page.getByText("Sign in to save this to your library.")).toBeVisible();
    // The button stays "Save" — nothing is persisted for a signed-out visitor.
    await expect(save).toBeVisible();
  });
});
