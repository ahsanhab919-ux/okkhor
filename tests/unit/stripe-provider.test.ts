import { createHmac } from "node:crypto";

import { createStripeProvider } from "@/src/modules/membership/infrastructure/providers/stripe-provider";
import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";

const CONFIG = { secretKey: "sk_test_123", webhookSecret: "whsec_test_123" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function signHeader(rawBody: string, timestamp = String(Math.floor(Date.now() / 1000))) {
  const signature = createHmac("sha256", CONFIG.webhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  return `t=${timestamp},v1=${signature}`;
}

describe("stripe provider", () => {
  afterEach(() => {
    resetBreakers();
    resetBulkheads();
  });

  it("returns the hosted checkout URL", async () => {
    const provider = createStripeProvider(CONFIG, async () =>
      jsonResponse({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }),
    );
    const result = await provider.createCheckout({
      paymentId: "pay-1",
      providerReference: "ref-1",
      amountMinor: 29900,
      currency: "BDT",
      planLabel: "Monthly",
      successUrl: "https://okkhor.io/ok",
      failUrl: "https://okkhor.io/fail",
      cancelUrl: "https://okkhor.io/cancel",
      ipnUrl: "https://okkhor.io/ipn",
      customer: { name: "Rahim", phone: "01710000000" },
    });
    expect(result.url).toBe("https://checkout.stripe.com/cs_1");
  });

  it("confirms a signed, paid checkout.session.completed event", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      id: "evt_paid",
      type: "checkout.session.completed",
      data: {
        object: {
          metadata: { providerReference: "ref-1" },
          amount_total: 29900,
          currency: "bdt",
          payment_status: "paid",
        },
      },
    });
    const event = await provider.parseWebhook({
      rawBody,
      headers: { "stripe-signature": signHeader(rawBody) },
    });
    expect(event).toEqual({
      providerReference: "ref-1",
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId: "evt_paid",
    });
  });

  it("keeps an unpaid checkout.session.completed event pending", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      id: "evt_unpaid",
      type: "checkout.session.completed",
      data: {
        object: {
          metadata: { providerReference: "ref-1" },
          amount_total: 29900,
          currency: "bdt",
          payment_status: "unpaid",
        },
      },
    });
    const event = await provider.parseWebhook({
      rawBody,
      headers: { "stripe-signature": signHeader(rawBody) },
    });
    expect(event.status).toBe("pending");
  });

  it("maps an expired session to cancelled", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      id: "evt_expired",
      type: "checkout.session.expired",
      data: { object: { metadata: { providerReference: "ref-1" } } },
    });
    const event = await provider.parseWebhook({
      rawBody,
      headers: { "stripe-signature": signHeader(rawBody) },
    });
    expect(event.status).toBe("cancelled");
  });

  it("refuses a stale but correctly signed event", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      id: "evt_stale",
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-1" }, payment_status: "paid" } },
    });
    const stale = String(Math.floor(Date.now() / 1000) - 400);
    await expect(
      provider.parseWebhook({ rawBody, headers: { "stripe-signature": signHeader(rawBody, stale) } }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_VALIDATION_FAILED" });
  });

  it("accepts the event when any v1 signature matches, so a rotated secret still verifies", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      id: "evt_rotated",
      type: "checkout.session.completed",
      data: {
        object: {
          metadata: { providerReference: "ref-1" },
          amount_total: 29900,
          currency: "bdt",
          payment_status: "paid",
        },
      },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const current = createHmac("sha256", CONFIG.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    // The valid signature is first. A header that keeps only the last v1 would reject this.
    const header = `t=${timestamp},v1=${current},v1=${"ab".repeat(32)}`;

    const event = await provider.parseWebhook({
      rawBody,
      headers: { "stripe-signature": header },
    });

    expect(event.eventId).toBe("evt_rotated");
    expect(event.status).toBe("confirmed");
  });

  it("rejects a tampered signature", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-1" } } },
    });
    await expect(
      provider.parseWebhook({ rawBody, headers: { "stripe-signature": "t=1,v1=deadbeef" } }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_VALIDATION_FAILED" });
  });
});
