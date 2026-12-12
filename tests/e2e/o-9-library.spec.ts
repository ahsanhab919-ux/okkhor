import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-9 — A member opens their Library page.
 *
 * /library is a member page and needs a signed-in session. This spec uses the shared member fixture,
 * which mints a session from the ephemeral trusted device; see `support/member.ts`.
 *
 * Run it with: `npm run test:e2e:member`.
 */
test.describe("O-9 · A member opens their Library page @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("sees the My Library heading, lead and a count or empty state", async ({ page }) => {
    await page.goto("/library");

    await expect(page.getByRole("heading", { name: "My Library" })).toBeVisible();
    await expect(
      page.getByText(
        "Everything you saved, newest first. Items that are no longer published drop off the list.",
      ),
    ).toBeVisible();

    const count = page.getByText(/^\d+ saved items?$/);
    const empty = page.getByText("Nothing saved yet. Browse the");
    await expect(count.or(empty).first()).toBeVisible();
  });
});
