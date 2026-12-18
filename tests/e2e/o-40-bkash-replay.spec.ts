import { test, expect } from "@playwright/test";
import { MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON, BASE_URL } from "./support/member";

/**
 * TestFarm case O-40 — Replayed bKash webhook or callback event leaves membership consistent.
 *
 * Verifies `/api/payments/webhooks/bkash` safely rejects/fails-closed on malformed or missing
 * `paymentID` callbacks without activating membership, and exercises idempotent callback replay
 * when `MEMBER_DEVICE_TOKEN` and `BKASH_REPLAY_PAYMENT_ID` are provided.
 */
const BKASH_REPLAY_PAYMENT_ID = process.env.BKASH_REPLAY_PAYMENT_ID;

test.describe("O-40 · Replayed bKash webhook or callback leaves membership consistent", () => {
  test("fails closed on bKash callback/webhook requests missing paymentID", async ({ request }) => {
    const getRes = await request.get("/api/payments/webhooks/bkash?status=success", {
      maxRedirects: 0,
    });
    expect(getRes.status()).toBe(303);
    expect(getRes.headers()["location"]).toMatch(/\/account\/plan\?status=failed/);

    const postRes = await request.post("/api/payments/webhooks/bkash", {
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: BASE_URL,
        "sec-fetch-site": "same-origin",
      },
      data: "status=success",
    });
    expect([400, 500]).toContain(postRes.status());
    if (postRes.status() === 400) {
      const body = (await postRes.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("MEMBERSHIP_VALIDATION_FAILED");
    }
  });

  test("replaying a bKash callback leaves member entitlement consistent", async ({
    playwright,
    request,
  }) => {
    test.skip(
      !MEMBER_DEVICE_TOKEN || !BKASH_REPLAY_PAYMENT_ID,
      `${MEMBER_SKIP_REASON} Also set BKASH_REPLAY_PAYMENT_ID to run live bKash callback replay.`,
    );

    const api = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      const memberEmail = process.env.MEMBER_EMAIL ?? "miriam.gault@demo.okkhor.io";
      const memberPassword =
        process.env.MEMBER_PASSWORD ?? process.env.DEMO_SEED_PASSWORD ?? "OkkhorDemo2026";

      const loginRes = await api.post("/api/auth/login", {
        data: { email: memberEmail, password: memberPassword },
        headers: {
          cookie: `okkhor_device=${MEMBER_DEVICE_TOKEN}`,
          origin: BASE_URL,
          "sec-fetch-site": "same-origin",
        },
      });
      expect(loginRes.status()).toBe(200);

      const beforeRes = await api.get("/api/membership");
      expect(beforeRes.status()).toBe(200);
      const beforeBody = (await beforeRes.json()) as { state?: { status?: string; planCode?: string } };

      const callbackUrl = `/api/payments/webhooks/bkash?paymentID=${encodeURIComponent(
        BKASH_REPLAY_PAYMENT_ID!,
      )}&status=success`;

      const firstReplay = await request.get(callbackUrl, { maxRedirects: 0 });
      const secondReplay = await request.get(callbackUrl, { maxRedirects: 0 });

      expect(firstReplay.status()).toBe(303);
      expect(secondReplay.status()).toBe(303);
      expect(firstReplay.headers()["location"]).toBe(secondReplay.headers()["location"]);

      const afterRes = await api.get("/api/membership");
      expect(afterRes.status()).toBe(200);
      const afterBody = (await afterRes.json()) as { state?: { status?: string; planCode?: string } };

      expect(afterBody.state?.status).toBe(beforeBody.state?.status);
      expect(afterBody.state?.planCode).toBe(beforeBody.state?.planCode);
    } finally {
      await api.dispose();
    }
  });
});
