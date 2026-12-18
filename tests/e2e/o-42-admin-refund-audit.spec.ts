import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-42 — Admin issues bKash payment refund and audit ledger records the action.
 *
 * Verifies `/admin-console/payments`, `/admin-console/membership-payments`,
 * `POST /api/admin/membership-payments/:id/refund`, and `GET /api/admin/audit` enforce staff
 * authentication, and exercises admin audit + optional live refund when `ADMIN_ACCESS_COOKIE`
 * (and optionally `BKASH_REFUND_PAYMENT_ID`) is provided.
 */
const ADMIN_ACCESS_COOKIE = process.env.ADMIN_ACCESS_COOKIE;
const BKASH_REFUND_PAYMENT_ID = process.env.BKASH_REFUND_PAYMENT_ID;
const BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io";

test.describe("O-42 · Admin payment refund gate and audit ledger", () => {
  test("gates /admin-console/payments, refund API, and /api/admin/audit for anonymous callers", async ({
    page,
    request,
  }) => {
    await page.goto("/admin-console/payments");
    await expect(page).toHaveURL(/\/auth/);

    await page.goto("/admin-console/membership-payments");
    await expect(page).toHaveURL(/\/auth/);

    const refundRes = await request.post("/api/admin/membership-payments/e2e-nonexistent/refund", {
      headers: {
        origin: BASE_URL,
        "sec-fetch-site": "same-origin",
      },
      data: { reason: "e2e_gate_check" },
    });
    expect([401, 403]).toContain(refundRes.status());

    const auditRes = await request.get("/api/admin/audit");
    expect([401, 403]).toContain(auditRes.status());
  });

  test("renders admin payments console and reads /api/admin/audit when admin session is provided", async ({
    page,
    request,
  }) => {
    test.skip(!ADMIN_ACCESS_COOKIE, "Set ADMIN_ACCESS_COOKIE to run live admin refund and audit checks.");

    await page.context().addCookies([
      {
        name: "okkhor_access",
        value: ADMIN_ACCESS_COOKIE!,
        url: BASE_URL,
      },
    ]);

    await page.goto("/admin-console/payments");
    await expect(page).toHaveURL(/\/admin-console\/payments/);

    await page.goto("/admin-console/membership-payments");
    await expect(page).toHaveURL(/\/admin-console\/membership-payments/);

    const headers = {
      cookie: `okkhor_access=${ADMIN_ACCESS_COOKIE}`,
      origin: BASE_URL,
      "sec-fetch-site": "same-origin",
    };

    if (BKASH_REFUND_PAYMENT_ID) {
      const refundRes = await request.post(
        `/api/admin/membership-payments/${encodeURIComponent(BKASH_REFUND_PAYMENT_ID)}/refund`,
        {
          headers: {
            ...headers,
            "idempotency-key": `e2e-o42-${BKASH_REFUND_PAYMENT_ID}`,
          },
          data: { reason: "e2e_o42_refund_verification", revokeAccess: false },
        },
      );
      expect(refundRes.status()).toBe(200);
      const refundBody = (await refundRes.json()) as { payment?: { status?: string } };
      expect(refundBody.payment?.status).toBe("refunded");
    }

    const auditRes = await request.get("/api/admin/audit", { headers });
    expect(auditRes.status()).toBe(200);
    const auditBody = (await auditRes.json()) as { entries?: unknown[] };
    expect(Array.isArray(auditBody.entries)).toBe(true);
  });
});
