import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as checkoutRoute } from "@/app/api/payments/checkout/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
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

function checkoutRequest(body: unknown, token?: string, headers: Record<string, string> = {}) {
  const request = new NextRequest(CHECKOUT, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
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

  it("returns the buyer to their intended episode after a verified payment (US-3.3)", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    await checkoutRoute(checkoutRequest({ planCode: "annual", next: "/archive/abc" }, token));

    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    expect(body).toContain("http://localhost/archive/abc?status=success");
  });

  it("honors the chosen provider over the deployment default", async () => {
    // The deployment default is bKash, but the member picked card on the plan page.
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "bkash";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_9", url: "https://checkout.stripe.com/cs_9" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    const response = await checkoutRoute(
      checkoutRequest({ planCode: "annual", provider: "stripe" }, token),
    );
    const payload = (await response.json()) as { checkout: { redirectUrl: string } };

    expect(response.status).toBe(201);
    expect(payload.checkout.redirectUrl).toBe("https://checkout.stripe.com/cs_9");
    // The gateway contacted is the chosen one (Stripe), not the env default (bKash).
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("api.stripe.com/v1/checkout/sessions");
  });

  it("ignores a non-string next instead of failing the checkout", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    // A JSON body can carry any type for `next`; the route must not hand a non-string to the path
    // guard (which trims its argument), and must still start the checkout on the confirmation leg.
    const response = await checkoutRoute(checkoutRequest({ planCode: "annual", next: 123 }, token));

    expect(response.status).toBe(201);
    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    expect(body).toContain("success_url=http://localhost/en/account/welcome?status=success");
  });

  it("keeps status=success in the query even when the return path carries a fragment (US-3.3)", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    await checkoutRoute(checkoutRequest({ planCode: "annual", next: "/archive/abc#notes" }, token));

    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    // Concatenating `?status=success` onto a fragment would bury it inside the fragment; the outcome
    // must sit in the query so the confirmation page can read it.
    expect(body).toContain("http://localhost/archive/abc?status=success#notes");
  });

  it("refuses an off-site next path and keeps the confirmation return (US-3.3)", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    await checkoutRoute(
      checkoutRequest({ planCode: "annual", next: "https://evil.example/phish" }, token),
    );

    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    expect(body).toContain("http://localhost/en/account/welcome?status=success");
    expect(body).not.toContain("evil.example");
  });

  it("sends a paid buyer to the confirmation and an abandoned one back to the plan grid", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    await checkoutRoute(checkoutRequest({ planCode: "annual" }, token));

    // Stripe carries a success leg and a cancel leg (it has no separate failure URL parameter).
    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    expect(body).toContain("success_url=http://localhost/en/account/welcome?status=success");
    expect(body).toContain("cancel_url=http://localhost/en/account/plan?status=cancelled");
  });

  it("keeps a Bangla buyer in Bangla on the return legs (locale continuity)", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    const response = await checkoutRoute(
      checkoutRequest({ planCode: "annual", locale: "bn" }, token),
    );

    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    expect(body).toContain("success_url=http://localhost/bn/account/welcome?status=success");
    expect(body).toContain("cancel_url=http://localhost/bn/account/plan?status=cancelled");
    // The bKash browser callback only sees `ipnUrl`, so the language rides across in this cookie.
    expect(response.headers.get("set-cookie")).toContain("okkhor_locale=bn");
  });

  it("names the checkout it just started on the confirmation leg, so the receipt is this one's", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    await checkoutRoute(checkoutRequest({ planCode: "annual" }, token));

    const payment = (await getMembershipRepository().listPayments({ limit: 10 }))[0];
    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));

    // The gateway leg is the only channel that survives the round-trip, so the freshly minted
    // payment id rides on it; without it the confirmation page could only guess from whichever
    // payment is newest on the account.
    expect(payment).toBeDefined();
    expect(body).toContain(`success_url=http://localhost/en/account/welcome?status=success&payment=${payment?.id}`);
  });

  it("builds the gateway legs on the forwarded public origin, not the internal container host", async () => {
    // Behind Caddy + Cloudflare the Node handler's own `Host` is the internal container address, so
    // `new URL(request.url).origin` produced `https://0.0.0.0:3000/...` legs — and bKash's WAF
    // rejects a `callbackURL` on that host (an HTML "Request Rejected" page our `post()` then fails
    // to parse as JSON, surfacing as a 502). The proxies set `X-Forwarded-Host`/`-Proto`.
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    const response = await checkoutRoute(
      checkoutRequest({ planCode: "annual" }, token, {
        "x-forwarded-host": "qa.okkhor.io",
        "x-forwarded-proto": "https",
      }),
    );

    expect(response.status).toBe(201);
    const body = decodeURIComponent(String(fetchSpy.mock.calls[0]?.[1]?.body ?? ""));
    expect(body).toContain("success_url=https://qa.okkhor.io/en/account/welcome?status=success");
    expect(body).toContain("cancel_url=https://qa.okkhor.io/en/account/plan?status=cancelled");
    expect(body).not.toContain("localhost");
  });
});
