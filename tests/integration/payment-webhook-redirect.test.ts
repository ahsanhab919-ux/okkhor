import { NextRequest } from "next/server";
import { vi } from "vitest";

import { GET as webhookGet } from "@/app/api/payments/webhooks/[provider]/route";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { resetBkashTokenCacheForTesting } from "@/src/modules/membership/infrastructure/providers/bkash-provider";
import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";

const BASE = "https://tokenized.sandbox.bkash.test/v1.2.0-beta";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function bkashCallback(query: string) {
  return new NextRequest(`http://localhost/api/payments/webhooks/bkash?${query}`, { method: "GET" });
}

/** A callback as it actually arrives in production: behind Caddy + Cloudflare, whose connection Host
 * is the internal container address and which carry the public host in the forwarded headers. */
function proxiedBkashCallback(query: string) {
  return new NextRequest(`http://0.0.0.0:3000/api/payments/webhooks/bkash?${query}`, {
    method: "GET",
    headers: { "x-forwarded-host": "qa.okkhor.io", "x-forwarded-proto": "https" },
  });
}

function context(provider: string) {
  return { params: Promise.resolve({ provider }) };
}

const COMPLETED = {
  statusCode: "0000",
  transactionStatus: "Completed",
  merchantInvoiceNumber: "ref-1",
  amount: "939.00",
  currency: "BDT",
};

describe("payment webhook browser redirect", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
    resetBkashTokenCacheForTesting();
    process.env.BKASH_USERNAME = "user";
    process.env.BKASH_PASSWORD = "pass";
    process.env.BKASH_APP_KEY = "key";
    process.env.BKASH_APP_SECRET = "secret";
    process.env.BKASH_BASE_URL = BASE;
  });

  afterEach(() => {
    delete process.env.BKASH_USERNAME;
    delete process.env.BKASH_PASSWORD;
    delete process.env.BKASH_APP_KEY;
    delete process.env.BKASH_APP_SECRET;
    delete process.env.BKASH_BASE_URL;
    resetBreakers();
    resetBulkheads();
    vi.restoreAllMocks();
  });

  it("redirects a confirmed bKash callback to the Thank-You screen", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input).replace(`${BASE}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok", expires_in: 3600 });
      }
      if (path === "/execute") {
        return jsonResponse(COMPLETED);
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    });

    const response = await webhookGet(bkashCallback("paymentID=P1&status=success"), context("bkash"));

    expect(response.status).toBe(303);
    // No `okkhor_locale` cookie on this callback, so the return leg falls back to the default locale.
    expect(response.headers.get("location")).toBe("http://localhost/en/account/welcome?status=success");
  });

  it("builds the return leg from the forwarded host, not the internal container origin", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input).replace(`${BASE}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok", expires_in: 3600 });
      }
      if (path === "/execute") {
        return jsonResponse(COMPLETED);
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    });

    const response = await webhookGet(proxiedBkashCallback("paymentID=P1&status=success"), context("bkash"));

    expect(response.status).toBe(303);
    // Behind Caddy the connection Host is the internal `0.0.0.0:3000`; the browser must be sent to
    // the public host the proxies forwarded, or the return leg can never resolve.
    expect(response.headers.get("location")).toBe(
      "https://qa.okkhor.io/en/account/welcome?status=success",
    );
  });

  it("redirects a cancelled bKash callback back to the plan grid", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input).replace(`${BASE}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok", expires_in: 3600 });
      }
      if (path === "/payment/status") {
        return jsonResponse({ ...COMPLETED, transactionStatus: "Cancelled" });
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    });

    const response = await webhookGet(bkashCallback("paymentID=P1&status=cancel"), context("bkash"));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost/en/account/plan?status=cancelled");
  });

  it("keeps a Bangla buyer in Bangla on the browser callback (locale continuity)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input).replace(`${BASE}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok", expires_in: 3600 });
      }
      if (path === "/execute") {
        return jsonResponse(COMPLETED);
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    });

    const request = bkashCallback("paymentID=P1&status=success");
    request.cookies.set("okkhor_locale", "bn");
    const response = await webhookGet(request, context("bkash"));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("http://localhost/bn/account/welcome?status=success");
  });

  it("refuses the redirect callback for a provider that does not use it", async () => {
    const response = await webhookGet(bkashCallback("paymentID=P1&status=success"), context("stripe"));

    expect(response.status).toBe(405);
  });

  it("carries the confirmed payment's id so the receipt is this checkout's", async () => {
    await getMembershipRepository().createPayment({
      id: "pay-bkash-1",
      userId: "user-bkash-1",
      provider: "bkash",
      providerReference: "ref-1",
      planCode: "annual",
      amountMinor: 93900,
      currency: "BDT",
      accessDays: 365,
      status: "pending",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const path = String(input).replace(`${BASE}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok", expires_in: 3600 });
      }
      if (path === "/execute") {
        return jsonResponse(COMPLETED);
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    });

    const response = await webhookGet(bkashCallback("paymentID=P1&status=success"), context("bkash"));

    expect(response.status).toBe(303);
    // The callback names the payment it just confirmed, so the confirmation page shows *this*
    // receipt rather than whichever payment happens to be newest on the account.
    expect(response.headers.get("location")).toBe(
      "http://localhost/en/account/welcome?status=success&payment=pay-bkash-1",
    );
  });
});
