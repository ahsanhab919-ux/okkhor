import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-10 — A member saves an episode and finds it in their Library.
 *
 * Saving needs a signed-in member session. This spec uses the shared member fixture, which mints a
 * session from the ephemeral trusted device; see `support/member.ts`.
 *
 * Saving mutates shared QA state, so the spec both starts from a known-unsaved episode (healing any
 * save an interrupted earlier run or retry left behind) and removes the item again at the end.
 *
 * Run it with: `npm run test:e2e:member`.
 */
test.describe("O-10 · A member saves an episode and finds it in their Library @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("saves an episode, sees it in My Library, then removes it", async ({ page }) => {
    await page.goto("/archive");
    // The archive is Netflix-style: the hero is a featured monograph with no visible page-title
    // band, so "Watch" survives only as the document's single accessible headline (the `sr-only`
    // `HeroFrame` contract in `watch-screen.tsx`). Assert it is attached, not visible — see o-2.
    await expect(page.getByRole("heading", { name: "Watch", exact: true }).first()).toBeAttached();

    // F9: the card body opens the Quick Preview dialog now, so reach the episode page from the
    // card's own play affordance.
    await page
      .getByRole("article")
      .first()
      .getByRole("button", { name: /^(Watch|Resume) / })
      .first()
      .click();
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);
    const episodeUrl = page.url();

    // The label is server-rendered from `isItemSaved` on the title page, so it is accurate at first
    // paint and safe to branch on.
    const saveButton = page.getByRole("button", { name: /Save$/ });
    const savedButton = page.getByRole("button", { name: /Saved in Library$/ });

    // Self-healing: an interrupted earlier run (or a retry of this one) can leave the episode saved,
    // and a stale save turns the "Save" click below into a no-op that silently poisons every retry.
    // Start from a known-unsaved state instead.
    await expect(saveButton.or(savedButton)).toBeVisible();
    if (await savedButton.isVisible()) {
      await savedButton.click();
      await expect(page.getByText("Removed from your library.")).toBeVisible();
    }

    await saveButton.click();
    // The button flips optimistically (`setSaved` runs before the write), but the toast is rendered
    // only after `POST /api/library/items` resolves. Waiting on it keeps the in-flight write from
    // being aborted by the `/library` navigation below, which would leave the item unwritten.
    await expect(page.getByText("Saved to your library.")).toBeVisible();

    await page.goto("/library");
    await expect(page.getByRole("heading", { name: "My Library" })).toBeVisible();
    await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();

    // Restore state: reopen the episode and toggle the save off.
    await page.goto(episodeUrl);
    await savedButton.click();
    await expect(page.getByText("Removed from your library.")).toBeVisible();
    await expect(saveButton).toBeVisible();
  });
});
