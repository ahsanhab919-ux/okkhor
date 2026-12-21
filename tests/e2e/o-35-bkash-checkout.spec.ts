import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-35 — Member initiates bKash checkout from /account/plan.
 *
 * Exercises `/account/plan` and `POST /api/payments/checkout` with `provider: "bkash"`, verifying
 * the server returns a valid bKash checkout redirect URL (sandbox on dev/QA).
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-35 · Member initiates bKash checkout from /account/plan @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("renders /account/plan and initiates bKash checkout URL", async ({ page }) => {
    await page.goto("/account/plan");
    await expect(page).toHaveURL(/\/account\/plan/);

    const checkout = await page.evaluate(async () => {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planCode: "monthly", provider: "bkash" }),
      });
      return { status: res.status, body: await res.json() };
    });

    expect([200, 201]).toContain(checkout.status);
    const redirectUrl =
      (checkout.body as { checkout?: { redirectUrl?: string } })?.checkout?.redirectUrl ?? "";
    expect(redirectUrl).toMatch(/^https:\/\/.*bkash\.com/i);
  });
});
