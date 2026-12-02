import { MembershipError } from "../../domain/membership-errors";
import type { PaymentProvider } from "../../domain/payment-provider";

import { createSslCommerzProvider } from "./sslcommerz-provider";
import { createStripeProvider } from "./stripe-provider";

export function getPaymentProvider(name: string): PaymentProvider {
  if (name === "stripe") {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!secretKey || !webhookSecret) {
      throw new MembershipError(
        "Stripe is selected but STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing.",
        "MEMBERSHIP_PROVIDER_INVALID",
        500,
      );
    }

    return createStripeProvider({ secretKey, webhookSecret });
  }

  if (name === "sslcommerz") {
    const storeId = process.env.SSLCOMMERZ_STORE_ID;
    const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
    const baseUrl = process.env.SSLCOMMERZ_BASE_URL ?? "https://sandbox.sslcommerz.com";

    if (!storeId || !storePassword) {
      throw new MembershipError(
        "SSLCommerz is selected but SSLCOMMERZ_STORE_ID or SSLCOMMERZ_STORE_PASSWORD is missing.",
        "MEMBERSHIP_PROVIDER_INVALID",
        500,
      );
    }

    return createSslCommerzProvider({ storeId, storePassword, baseUrl });
  }

  throw new MembershipError(
    `Unknown payment provider: ${name}.`,
    "MEMBERSHIP_PROVIDER_INVALID",
    400,
  );
}
