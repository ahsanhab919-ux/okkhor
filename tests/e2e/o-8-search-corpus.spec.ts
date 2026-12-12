import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-8 — A member can search the corpus.
 *
 * /search is part of the member experience and needs a signed-in session. This spec uses the shared
 * member fixture, which mints a session from the ephemeral trusted device; see `support/member.ts`.
 *
 * Run it with: `npm run test:e2e:member`.
 */
test.describe("O-8 · A member can search the corpus @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("submits a query and sees the Results section", async ({ page }) => {
    await page.goto("/search");
    await expect(page.getByRole("heading", { name: "Deep Archive Explorer" })).toBeVisible();

    const query = page.locator('input[name="q"]');
    await query.fill("phonetics");
    await expect(query).toHaveValue("phonetics");

    await page.getByRole("button", { name: "Search", exact: true }).click();

    await expect(page.getByText("Results", { exact: true })).toBeVisible();
    await expect(page.getByText(/^\d+ match(es)?$/)).toBeVisible();
  });
});
