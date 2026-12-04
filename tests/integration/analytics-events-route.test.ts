import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as eventsRoute } from "@/app/api/analytics/events/route";
import { POST as checkoutRoute } from "@/app/api/payments/checkout/route";
import { POST as webhookRoute } from "@/app/api/payments/webhooks/[provider]/route";
import { countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import { getAnalyticsStore, resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const EVENTS = "http://localhost/api/analytics/events";
const FULL_WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

function eventRequest(body: unknown, token?: string) {
  const request = new NextRequest(EVENTS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function learnerToken() {
  return (
    await provisionUser({
      email: "member-01710000020@example.com",
      phoneNumber: "01710000020",
      displayName: "Viewer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    })
  ).tokens.accessToken;
}

describe("analytics events route", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  afterEach(() => {
    delete process.env.MEMBERSHIP_PAYMENT_PROVIDER;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    vi.restoreAllMocks();
  });

  it("records an anonymous player event with 202", async () => {
    const response = await eventsRoute(
      eventRequest({ name: "playback_start", sessionId: "sess-1", episodeId: "ep-1" }),
    );
    const payload = (await response.json()) as { event: { id: string } };

    expect(response.status).toBe(202);
    expect(payload.event.id).toMatch(/^[0-9a-f-]{36}$/);
    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "playback_start", count: 1 }]);
  });

  it("attributes the event to the signed-in member and never trusts a body userId", async () => {
    const token = await learnerToken();
    await eventsRoute(
      eventRequest({ name: "resume_success", sessionId: "sess-1", userId: "attacker" }, token),
    );

    const stored = Array.from(getAnalyticsStore().events.values());
    expect(stored).toHaveLength(1);
    expect(stored[0]?.name).toBe("resume_success");
    expect(stored[0]?.userId).toEqual(expect.any(String));
    expect(stored[0]?.userId).not.toBe("attacker");
  });

  it("rejects an event name outside the taxonomy with 400", async () => {
    const response = await eventsRoute(eventRequest({ name: "not_a_real_event", sessionId: "sess-1" }));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("ANALYTICS_VALIDATION_FAILED");
  });

  it("emits checkout_start when a checkout begins", async () => {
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
    const request = new NextRequest("http://localhost/api/payments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planCode: "monthly" }),
    });
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);

    await checkoutRoute(request);

    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "checkout_start", count: 1 }]);
  });

  it("emits checkout_success when a webhook activates a membership", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    await getMembershipRepository().createPayment({
      id: "pay-9",
      userId: "user-9",
      provider: "stripe",
      providerReference: "ref-9",
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-9" }, amount_total: 29900, currency: "bdt" } },
    });
    const timestamp = "1700000000";
    const signature = createHmac("sha256", "whsec_test_1").update(`${timestamp}.${body}`).digest("hex");
    const request = new NextRequest("http://localhost/api/payments/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
      body,
    });

    await webhookRoute(request, { params: Promise.resolve({ provider: "stripe" }) });

    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "checkout_success", count: 1 }]);
  });
});
