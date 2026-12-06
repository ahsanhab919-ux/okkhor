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
    const parts = header.split(",").reduce<Record<string, string>>((acc, part) => {
      const [key, value] = part.split("=");
      if (key && value) {
        acc[key] = value;
      }
      return acc;
    }, {});
    const timestamp = parts.t;
    const signature = parts.v1;

    if (!timestamp || !signature) {
      throw new MembershipError(
        "Stripe signature header is malformed.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    const expected = createHmac("sha256", config.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    const expectedBuffer = Buffer.from(expected, "utf8");
    const actualBuffer = Buffer.from(signature, "utf8");

    if (
      expectedBuffer.length !== actualBuffer.length ||
      !timingSafeEqual(expectedBuffer, actualBuffer)
    ) {
      throw new MembershipError(
        "Stripe signature verification failed.",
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
      type?: string;
      data?: {
        object?: {
          client_reference_id?: string;
          metadata?: { providerReference?: string };
          amount_total?: number;
          currency?: string;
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

    const status =
      event.type === "checkout.session.completed"
        ? "confirmed"
        : event.type === "checkout.session.expired"
          ? "cancelled"
          : "failed";

    return {
      providerReference,
      status,
      amountMinor: object?.amount_total ?? 0,
      currency: (object?.currency ?? "bdt").toUpperCase(),
    };
  }

  return { name: "stripe", createCheckout, parseWebhook };
}
