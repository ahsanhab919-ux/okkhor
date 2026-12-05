import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as checkoutRoute } from "@/app/api/payments/checkout/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const CHECKOUT = "http://localhost/api/payments/checkout";

async function learnerToken() {
  return (
    await provisionUser({
      email: "member-01710000010@example.com",
      phoneNumber: "01710000010",
      displayName: "Buyer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    })
  ).tokens.accessToken;
}

function checkoutRequest(body: unknown, token?: string) {
  const request = new NextRequest(CHECKOUT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

describe("payment checkout route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  afterEach(() => {
    delete process.env.MEMBERSHIP_PAYMENT_PROVIDER;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    vi.restoreAllMocks();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await checkoutRoute(checkoutRequest({ planCode: "monthly" }));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("returns 404 for an unknown plan", async () => {
    const token = await learnerToken();
    const response = await checkoutRoute(checkoutRequest({ planCode: "lifetime" }, token));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("MEMBERSHIP_PLAN_NOT_FOUND");
  });

  it("starts a stripe checkout and returns the gateway url", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    const response = await checkoutRoute(checkoutRequest({ planCode: "annual" }, token));
    const payload = (await response.json()) as { checkout: { redirectUrl: string } };

    expect(response.status).toBe(201);
    expect(payload.checkout.redirectUrl).toBe("https://checkout.stripe.com/cs_1");
  });
});
