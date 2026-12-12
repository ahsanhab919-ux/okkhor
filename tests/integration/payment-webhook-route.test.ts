import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";

import { POST as webhookRoute } from "@/app/api/payments/webhooks/[provider]/route";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const WEBHOOK = "http://localhost/api/payments/webhooks/stripe";

function webhookContext(provider: string) {
  return { params: Promise.resolve({ provider }) };
}

function signedRequest(
  body: string,
  secret: string,
  timestamp = String(Math.floor(Date.now() / 1000)),
) {
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

  return new NextRequest(WEBHOOK, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "stripe-signature": `t=${timestamp},v1=${signature}`,
    },
    body,
  });
}

function completedBody(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    id: "evt_default",
    type: "checkout.session.completed",
    data: {
      object: {
        metadata: { providerReference: "ref-9" },
        amount_total: 29900,
        currency: "bdt",
        payment_status: "paid",
        ...overrides,
      },
    },
  });
}

describe("payment webhook route", () => {
  beforeEach(async () => {
    resetMembershipStoreForTesting();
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
  });

  afterEach(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it("returns 503 when a signed event arrives before the payment row exists", async () => {
    const body = JSON.stringify({
      id: "evt_early",
      type: "checkout.session.completed",
      data: {
        object: {
          metadata: { providerReference: "not-created-yet" },
          amount_total: 29900,
          currency: "bdt",
          payment_status: "paid",
        },
      },
    });

    const early = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    const earlyPayload = (await early.json()) as { error: { code: string } };
    expect(early.status).toBe(503);
    expect(earlyPayload.error.code).toBe("MEMBERSHIP_NOT_FOUND");

    await getMembershipRepository().createPayment({
      id: "pay-early",
      userId: "user-early",
      provider: "stripe",
      providerReference: "not-created-yet",
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const retry = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    const retryPayload = (await retry.json()) as { outcome: string };
    expect(retry.status).toBe(200);
    expect(retryPayload.outcome).toBe("activated");
  });

  it("confirms a signed checkout.session.completed event that is paid", async () => {
    const response = await webhookRoute(
      signedRequest(completedBody(), "whsec_test_1"),
      webhookContext("stripe"),
    );
    const payload = (await response.json()) as { outcome: string };

    expect(response.status).toBe(200);
    expect(payload.outcome).toBe("activated");

    const confirmed = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(confirmed?.status).toBe("confirmed");
  });

  it("leaves the payment pending for an unpaid checkout.session.completed event", async () => {
    const response = await webhookRoute(
      signedRequest(completedBody({ payment_status: "unpaid" }), "whsec_test_1"),
      webhookContext("stripe"),
    );
    const payload = (await response.json()) as { outcome: string };

    expect(response.status).toBe(200);
    expect(payload.outcome).toBe("ignored");

    const payment = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(payment?.status).toBe("pending");
  });

  it("keeps a confirmed payment confirmed when a later failure event arrives", async () => {
    const paid = await webhookRoute(
      signedRequest(completedBody({ payment_status: "paid" }), "whsec_test_1"),
      webhookContext("stripe"),
    );
    expect(((await paid.json()) as { outcome: string }).outcome).toBe("activated");

    const expired = JSON.stringify({
      id: "evt_expired_after_paid",
      type: "checkout.session.expired",
      data: { object: { metadata: { providerReference: "ref-9" } } },
    });
    const response = await webhookRoute(signedRequest(expired, "whsec_test_1"), webhookContext("stripe"));
    const payload = (await response.json()) as { outcome: string };

    expect(response.status).toBe(200);
    expect(payload.outcome).toBe("already_confirmed");
    const payment = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(payment?.status).toBe("confirmed");
  });

  it("cancels the payment for a checkout.session.expired event", async () => {
    const body = JSON.stringify({
      id: "evt_expired",
      type: "checkout.session.expired",
      data: { object: { metadata: { providerReference: "ref-9" } } },
    });

    const response = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    const payload = (await response.json()) as { outcome: string };

    expect(response.status).toBe(200);
    expect(payload.outcome).toBe("updated");

    const payment = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(payment?.status).toBe("cancelled");
  });

  it("ignores a replayed event with the same id", async () => {
    const body = completedBody({ payment_status: "paid" });

    const first = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    expect(((await first.json()) as { outcome: string }).outcome).toBe("activated");

    const replay = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    const payload = (await replay.json()) as { outcome: string };

    expect(replay.status).toBe(200);
    expect(payload.outcome).toBe("ignored");

    const payment = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(payment?.status).toBe("confirmed");
  });

  it("rejects a confirmed event whose currency does not match the payment", async () => {
    const response = await webhookRoute(
      signedRequest(completedBody({ currency: "usd" }), "whsec_test_1"),
      webhookContext("stripe"),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(409);
    expect(payload.error.code).toBe("MEMBERSHIP_CURRENCY_MISMATCH");

    const retry = await webhookRoute(
      signedRequest(completedBody({ currency: "usd" }), "whsec_test_1"),
      webhookContext("stripe"),
    );
    const retryPayload = (await retry.json()) as { error?: { code: string }; outcome?: string };

    expect(retry.status).toBe(409);
    expect(retryPayload.error?.code).toBe("MEMBERSHIP_CURRENCY_MISMATCH");
    expect(retryPayload.outcome).toBeUndefined();

    const payment = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(payment?.status).toBe("pending");
  });

  it("refuses a correctly signed but stale event", async () => {
    const stale = String(Math.floor(Date.now() / 1000) - 400);
    const response = await webhookRoute(
      signedRequest(completedBody(), "whsec_test_1", stale),
      webhookContext("stripe"),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("MEMBERSHIP_VALIDATION_FAILED");
  });

  it("refuses a tampered signature with 400", async () => {
    const body = completedBody();
    const request = new NextRequest(WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
      body,
    });

    const response = await webhookRoute(request, webhookContext("stripe"));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("MEMBERSHIP_VALIDATION_FAILED");
  });
});
