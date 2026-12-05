import { MembershipError } from "../../domain/membership-errors";
import type {
  CheckoutRequest,
  CheckoutResult,
  FetchLike,
  NormalizedEvent,
  PaymentProvider,
  RawWebhookInput,
} from "../../domain/payment-provider";

export type SslCommerzConfig = {
  storeId: string;
  storePassword: string;
  baseUrl: string;
};

export function createSslCommerzProvider(
  config: SslCommerzConfig,
  fetchImpl: FetchLike = fetch,
): PaymentProvider {
  async function createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const body = new URLSearchParams({
      store_id: config.storeId,
      store_passwd: config.storePassword,
      total_amount: (request.amountMinor / 100).toFixed(2),
      currency: request.currency,
      tran_id: request.providerReference,
      success_url: request.successUrl,
      fail_url: request.failUrl,
      cancel_url: request.cancelUrl,
      ipn_url: request.ipnUrl,
      cus_name: request.customer.name,
      cus_email: request.customer.email ?? "noreply@okkhor.io",
      cus_phone: request.customer.phone,
      product_name: request.planLabel,
      product_category: "membership",
      shipping_method: "NO",
      num_of_item: "1",
    });

    const response = await fetchImpl(`${config.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new MembershipError(
        "SSLCommerz could not start a checkout session.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const payload = (await response.json()) as {
      GatewayPageURL?: string;
      failedreason?: string;
    };

    if (!payload.GatewayPageURL) {
      throw new MembershipError(
        payload.failedreason ?? "SSLCommerz returned no checkout URL.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    return {
      url: payload.GatewayPageURL,
      providerReference: request.providerReference,
      // SSLCommerz's `tran_id` is our own reference — it doubles as the gateway id.
      gatewayPaymentId: request.providerReference,
    };
  }

  async function parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent> {
    const params = new URLSearchParams(input.rawBody);
    const valId = params.get("val_id");
    const tranId = params.get("tran_id");

    if (!valId || !tranId) {
      throw new MembershipError(
        "SSLCommerz callback is missing val_id or tran_id.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    const query = new URLSearchParams({
      val_id: valId,
      store_id: config.storeId,
      store_passwd: config.storePassword,
      format: "json",
    });

    const response = await fetchImpl(
      `${config.baseUrl}/validator/api/validationserverAPI.php?${query.toString()}`,
    );

    if (!response.ok) {
      throw new MembershipError(
        "SSLCommerz validation request failed.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const validation = (await response.json()) as {
      status?: string;
      amount?: string;
      currency?: string;
      tran_id?: string;
    };

    const validated = validation.status === "VALID" || validation.status === "VALIDATED";
    const amount = Number(validation.amount);

    return {
      providerReference: validation.tran_id ?? tranId,
      status: validated ? "confirmed" : "failed",
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
      currency: (validation.currency ?? "BDT").toUpperCase(),
    };
  }

  return { name: "sslcommerz", createCheckout, parseWebhook };
}
