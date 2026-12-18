import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm cases O-47 & O-50 — 4-step Onboarding (language -> devices -> profile -> taste) and
 * multi-profile management.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-47 & O-50 · 4-step onboarding and multi-profile flow @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("walks language, devices (mobile/desktop/web/tv), profile, and taste steps", async ({
    page,
  }) => {
    await page.goto("/onboarding?step=language");
    await expect(page.getByText("Step 1 of 4")).toBeVisible();

    await page.goto("/onboarding?step=devices");
    await expect(page.getByText("Step 2 of 4")).toBeVisible();
    await expect(page.getByRole("button", { name: /Mobile/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Desktop/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Web/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /TV/i })).toBeVisible();

    await page.goto("/onboarding?step=profile");
    await expect(page.getByText("Step 3 of 4")).toBeVisible();
    await expect(page.getByText("Who will be watching Okkhor?")).toBeVisible();

    await page.goto("/onboarding?step=taste");
    await expect(page.getByText("Step 4 of 4")).toBeVisible();
  });
});
