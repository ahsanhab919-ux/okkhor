import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-7 — A wrong password is rejected at sign-in.
 *
 * Public flow: no account or device fixture required. The recorded expectation was corrected to
 * the real on-screen copy "Invalid email or password." (the identity catalog's `loginFailed`
 * string is not used on this path).
 */
test.describe("O-7 · A wrong password is rejected at sign-in", () => {
  test("shows an invalid-credentials message and stays on /auth", async ({ page }) => {
    await page.goto("/auth");

    await expect(page.getByRole("heading", { name: "Sign In to Okkhor" })).toBeVisible();

    await page.locator("#credential-email").fill("miriam.gault@demo.okkhor.io");
    await page.locator("#credential-password").fill("definitely-the-wrong-password");
    await page.getByRole("button", { name: "Login and Continue" }).click();

    await expect(page.getByText("Invalid email or password.")).toBeVisible();
    await expect(page).toHaveURL(/\/auth(\?|$)/);
  });
});
