import { MembershipError } from "../../domain/membership-errors";
import type { SelectablePaymentProvider } from "../../domain/membership-schemas";
import type { PaymentProvider } from "../../domain/payment-provider";

import { createBkashProvider } from "./bkash-provider";
import { createSslCommerzProvider } from "./sslcommerz-provider";
import { createStripeProvider } from "./stripe-provider";

function hasBkashCredentials(): boolean {
  return Boolean(
    process.env.BKASH_USERNAME &&
      process.env.BKASH_PASSWORD &&
      process.env.BKASH_APP_KEY &&
      process.env.BKASH_APP_SECRET,
  );
}

function hasStripeCredentials(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
}

/**
 * The methods the plan page may offer. Only a provider whose credentials are present can actually
 * start a checkout, so an unconfigured one is never shown. When neither selectable provider is
 * configured the deployment default is offered — but only if it is itself selectable; a deployment
 * on another provider (e.g. `sslcommerz`) gets an empty list, so the page offers no choice and
 * checkout keeps falling back to the server's configured provider.
 */
export function listOfferedPaymentProviders(): SelectablePaymentProvider[] {
  const configured: SelectablePaymentProvider[] = [];

  if (hasBkashCredentials()) {
    configured.push("bkash");
  }

  if (hasStripeCredentials()) {
    configured.push("stripe");
  }

  if (configured.length > 0) {
    return configured;
  }

  const fallback = process.env.MEMBERSHIP_PAYMENT_PROVIDER;

  if (fallback === "stripe") {
    return ["stripe"];
  }

  if (fallback === undefined || fallback === "" || fallback === "bkash") {
    return ["bkash"];
  }

  return [];
}

export function getPaymentProvider(name: string): PaymentProvider {
  if (name === "bkash") {
    const username = process.env.BKASH_USERNAME;
    const password = process.env.BKASH_PASSWORD;
    const appKey = process.env.BKASH_APP_KEY;
    const appSecret = process.env.BKASH_APP_SECRET;
    const baseUrl = process.env.BKASH_BASE_URL ?? "https://tokenized.sandbox.bka.sh/v1.2.0-beta";

    if (!username || !password || !appKey || !appSecret) {
      throw new MembershipError(
        "bKash is selected but BKASH_USERNAME, BKASH_PASSWORD, BKASH_APP_KEY or BKASH_APP_SECRET is missing.",
        "MEMBERSHIP_PROVIDER_INVALID",
        500,
      );
    }

    return createBkashProvider({ baseUrl, username, password, appKey, appSecret });
  }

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
