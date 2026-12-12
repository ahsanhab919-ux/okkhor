import { createHmac, timingSafeEqual } from "node:crypto";

import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";

import { MembershipError } from "../../domain/membership-errors";
import type {
  CheckoutRequest,
  CheckoutResult,
  FetchLike,
  NormalizedEvent,
  PaymentProvider,
  RawWebhookInput,
} from "../../domain/payment-provider";

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
  baseUrl?: string;
};

export function createStripeProvider(
  config: StripeConfig,
  fetchImpl: FetchLike = fetch,
): PaymentProvider {
  const baseUrl = config.baseUrl ?? "https://api.stripe.com";

  async function createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const body = new URLSearchParams();
    body.set("mode", "payment");
    body.set("success_url", request.successUrl);
    body.set("cancel_url", request.cancelUrl);
    body.set("client_reference_id", request.providerReference);
    body.set("metadata[providerReference]", request.providerReference);
    body.set("line_items[0][quantity]", "1");
    body.set("line_items[0][price_data][currency]", request.currency.toLowerCase());
    body.set("line_items[0][price_data][unit_amount]", String(request.amountMinor));
    body.set("line_items[0][price_data][product_data][name]", request.planLabel);

    // The resilience command owns the timeout, breaker, and bulkhead (spec §6); only a transport
    // failure or a non-2xx response degrades the outcome, so the "no session" check stays outside it
    // with its own message (plan §1120).
    const outcome = await withResilience(DEPENDENCY_POLICIES.payments, async (signal) => {
      const response = await fetchImpl(`${baseUrl}/v1/checkout/sessions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        signal,
        body: body.toString(),
      });

      if (!response.ok) {
        throw new DependencyRejected("Stripe could not start a checkout session.");
      }

      return (await response.json()) as { id?: string; url?: string };
    });

    if (!outcome.ok) {
      throw new MembershipError(
        outcome.reason === "rejected"
          ? "Stripe could not start a checkout session."
          : "Stripe could not be reached.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const payload = outcome.value;

    if (!payload.url || !payload.id) {
      throw new MembershipError(
        "Stripe returned no checkout session.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    return {
      url: payload.url,
      providerReference: request.providerReference,
      gatewayPaymentId: payload.id,
    };
  }

  function verifySignature(rawBody: string, header: string): void {
    // Stripe puts one `v1` per signing secret. During secret rotation the header carries both,
    // and the event is genuine when any of them matches the secret this process still holds.
    let timestamp = "";
    const signatures: string[] = [];
    for (const part of header.split(",")) {
      const separator = part.indexOf("=");
      if (separator === -1) {
        continue;
      }
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (!value) {
        continue;
      }
      if (key === "t") {
        timestamp = value;
      } else if (key === "v1") {
        signatures.push(value);
      }
    }

    if (!timestamp || signatures.length === 0) {
      throw new MembershipError(
        "Stripe signature header is malformed.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    // Parse the timestamp as integer epoch-seconds before the HMAC, so the signed payload and the
    // tolerance check below use the same numeric value.
    const timestampSeconds = Number.parseInt(timestamp, 10);

    const expected = createHmac("sha256", config.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    const expectedBuffer = Buffer.from(expected, "utf8");
    let matched = false;
    for (const signature of signatures) {
      const actualBuffer = Buffer.from(signature, "utf8");
      if (actualBuffer.length !== expectedBuffer.length) {
        continue;
      }
      matched = timingSafeEqual(expectedBuffer, actualBuffer) || matched;
    }

    if (!matched) {
      throw new MembershipError(
        "Stripe signature verification failed.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    // Reject a correctly signed but stale event: a captured signature may only be replayed inside
    // the short window Stripe itself allows, so an old signed event cannot be resent later.
    if (
      !Number.isFinite(timestampSeconds) ||
      Math.abs(Date.now() / 1000 - timestampSeconds) > 300
    ) {
      throw new MembershipError(
        "Stripe signature timestamp is outside the allowed tolerance.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }
  }

  async function parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent> {
    const header = input.headers["stripe-signature"];

    if (!header) {
      throw new MembershipError(
        "Stripe signature header is missing.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    verifySignature(input.rawBody, header);

    const event = JSON.parse(input.rawBody) as {
      id?: string;
      type?: string;
      data?: {
        object?: {
          client_reference_id?: string;
          metadata?: { providerReference?: string };
          amount_total?: number;
          currency?: string;
          payment_status?: string;
        };
      };
    };

    const object = event.data?.object;
    const providerReference = object?.metadata?.providerReference ?? object?.client_reference_id;

    if (!providerReference) {
      throw new MembershipError(
        "Stripe event has no provider reference.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    // `checkout.session.completed` fires for both a paid and a pending async session: only
    // `payment_status: "paid"` is money in hand. An unpaid completion stays `pending` so the
    // payment is not marked paid; the async success event confirms it once the funds clear.
    const status =
      event.type === "checkout.session.async_payment_succeeded"
        ? "confirmed"
        : event.type === "checkout.session.completed"
          ? object?.payment_status === "paid"
            ? "confirmed"
            : "pending"
          : event.type === "checkout.session.expired"
            ? "cancelled"
            : "failed";

    return {
      providerReference,
      status,
      amountMinor: object?.amount_total ?? 0,
      // Never default the currency: an absent currency must not be silently treated as the
      // recorded payment's currency (the service compares it and refuses a mismatch).
      currency: (object?.currency ?? "").toUpperCase(),
      eventId: event.id,
    };
  }

  return { name: "stripe", createCheckout, parseWebhook };
}
