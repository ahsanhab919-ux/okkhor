import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-12 — The password reset wizard starts from the sign-in page.
 *
 * Public flow: no account or device fixture required. Step 3 submits a real reset-code request,
 * so this spec depends on the QA reset endpoint being reachable and not in a resend cooldown.
 */
test.describe("O-12 · The password reset wizard starts from the sign-in page", () => {
  test("walks from Forgot Password to the reset-code step", async ({ page }) => {
    await page.goto("/auth");

    // This spec is checked out from `main` but runs against whichever environment a push deployed
    // (`.github/workflows/deploy.yml` smoke-public: a `main` push smokes production, a `development`
    // push smokes QA). Production's sign-in screen still tucks the reset entry point behind a
    // "Get Help" disclosure; QA exposes "Forgot Password?" directly. Dismiss the disclosure only when
    // the deployed screen offers it, then take the reset entry point.
    const getHelp = page.getByRole("button", { name: "Get Help" });
    if (await getHelp.count()) {
      await getHelp.click();
    }

    await page.getByRole("button", { name: "Forgot Password?" }).click();
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();

    await page.locator("#reset-email").fill("miriam.gault@demo.okkhor.io");
    await page.getByRole("button", { name: "Send reset code" }).click();

    await expect(page.getByRole("heading", { name: "Enter the reset code" })).toBeVisible();
    await expect(page.getByText("Reset code", { exact: true }).first()).toBeVisible();
  });
});
