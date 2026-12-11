import { test, expect } from "@playwright/test";

import {
  MEMBER_DEVICE_TOKEN,
  MEMBER_EMAIL,
  MEMBER_PASSWORD,
  MEMBER_SKIP_REASON,
  seedTrustedDevice,
} from "./support/member";

/**
 * TestFarm case O-6 — A member signs in with email and password.
 *
 * Runs under the ephemeral trusted-device fixture; see `support/member.ts` for the why. Unlike the
 * other member specs this one exercises sign-in itself, so it seeds only the `okkhor_device` cookie
 * and drives the real form rather than reusing an API-minted session.
 *
 * Run it with: `npm run test:e2e:member`.
 */
test.describe("O-6 · A member signs in with email and password @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("signs in and reaches the protected experience", async ({ page }) => {
    await seedTrustedDevice(page);

    await page.goto("/auth");
    await expect(page.getByRole("heading", { name: "Sign In to Okkhor" })).toBeVisible();

    const email = page.locator("#credential-email");
    await email.fill(MEMBER_EMAIL);
    await expect(email).toHaveValue(MEMBER_EMAIL);

    const password = page.locator("#credential-password");
    await password.fill(MEMBER_PASSWORD);
    await expect(password).toHaveAttribute("type", "password");

    await page.getByRole("button", { name: "Login and Continue" }).click();

    await expect(
      page.getByText("Login successful. Redirecting to your protected destination."),
    ).toBeVisible();
  });
});
