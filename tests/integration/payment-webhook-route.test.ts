import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";

import { POST as webhookRoute } from "@/app/api/payments/webhooks/[provider]/route";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const WEBHOOK = "http://localhost/api/payments/webhooks/stripe";

function webhookContext(provider: string) {
  return { params: Promise.resolve({ provider }) };
}

function signedRequest(body: string, secret: string) {
  const timestamp = "1700000000";
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

  return new NextRequest(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
    body,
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

  it("confirms a signed checkout.session.completed event", async () => {
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-9" }, amount_total: 29900, currency: "bdt" } },
    });

    const response = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    const payload = (await response.json()) as { outcome: string };

    expect(response.status).toBe(200);
    expect(payload.outcome).toBe("activated");

    const confirmed = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(confirmed?.status).toBe("confirmed");
  });

  it("refuses a tampered signature with 400", async () => {
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-9" }, amount_total: 29900, currency: "bdt" } },
    });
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
