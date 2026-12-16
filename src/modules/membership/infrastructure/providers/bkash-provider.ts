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
  RefundRequest,
  RefundResult,
} from "../../domain/payment-provider";

/**
 * bKash Tokenized Checkout (URL based, `mode=0011`, `intent=sale`).
 *
 * Flow: grant token → `create` returns `bkashURL` → the customer pays on bKash → bKash redirects the
 * browser to `callbackURL?paymentID=…&status=success|failure|cancel` → we call `execute` (falling
 * back to `payment/status`) and trust only that server-to-server answer. The redirect itself is
 * never treated as proof: amount, currency and invoice all come from bKash's response.
 */
export type BkashConfig = {
  baseUrl: string; // e.g. https://tokenized.sandbox.bka.sh/v1.2.0-beta
  username: string;
  password: string;
  appKey: string;
  appSecret: string;
};

type BkashEnvelope = {
  statusCode?: string;
  statusMessage?: string;
  errorCode?: string;
  errorMessage?: string;
};

type GrantResponse = BkashEnvelope & { id_token?: string; expires_in?: number | string };
type CreateResponse = BkashEnvelope & { paymentID?: string; bkashURL?: string };
type PaymentResponse = BkashEnvelope & {
  paymentID?: string;
  trxID?: string;
  transactionStatus?: string;
  amount?: string;
  currency?: string;
  merchantInvoiceNumber?: string;
};
type RefundResponse = BkashEnvelope & { trxID?: string; amount?: string; currency?: string };

// Tokens live ~1h; refresh a few minutes early. Keyed per credential set so sandbox and live never mix.
const TOKEN_SAFETY_MS = 5 * 60 * 1000;
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export function resetBkashTokenCacheForTesting() {
  tokenCache.clear();
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function createBkashProvider(config: BkashConfig, fetchImpl: FetchLike = fetch): PaymentProvider {
  const checkoutBase = `${trimSlash(config.baseUrl)}/tokenized/checkout`;
  const cacheKey = `${checkoutBase}|${config.username}|${config.appKey}`;

  async function post<T extends BkashEnvelope>(path: string, body: unknown, headers: Record<string, string>): Promise<T> {
    // The resilience command owns the timeout, breaker, and bulkhead (spec §6).
    const outcome = await withResilience(DEPENDENCY_POLICIES.payments, async (signal) => {
      const response = await fetchImpl(`${checkoutBase}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
        signal,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new DependencyRejected(`bKash rejected the request (${response.status}).`);
      }

      return (await response.json()) as T;
    });

    if (!outcome.ok) {
      throw new MembershipError(
        outcome.reason === "rejected"
          ? (outcome.detail ?? "bKash rejected the request.")
          : "bKash could not be reached.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    return outcome.value;
  }

  async function grantToken(): Promise<string> {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.token;
    }

    const payload = await post<GrantResponse>(
      "/token/grant",
      { app_key: config.appKey, app_secret: config.appSecret },
      { username: config.username, password: config.password },
    );

    if (!payload.id_token) {
      throw new MembershipError(
        payload.statusMessage ?? payload.errorMessage ?? "bKash did not issue an access token.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const ttlMs = (Number(payload.expires_in) || 3600) * 1000;
    tokenCache.set(cacheKey, { token: payload.id_token, expiresAt: Date.now() + ttlMs - TOKEN_SAFETY_MS });
    return payload.id_token;
  }

  async function authed<T extends BkashEnvelope>(path: string, body: unknown): Promise<T> {
    const token = await grantToken();
    return post<T>(path, body, { Authorization: token, "X-APP-Key": config.appKey });
  }

  async function createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    if (request.currency.toUpperCase() !== "BDT") {
      throw new MembershipError("bKash only accepts BDT payments.", "MEMBERSHIP_PROVIDER_INVALID", 400);
    }

    const payload = await authed<CreateResponse>("/create", {
      mode: "0011",
      payerReference: request.customer.phone || request.paymentId,
      callbackURL: request.ipnUrl,
      amount: (request.amountMinor / 100).toFixed(2),
      currency: "BDT",
      intent: "sale",
      merchantInvoiceNumber: request.providerReference,
    });

    if (payload.statusCode !== "0000" || !payload.bkashURL || !payload.paymentID) {
      throw new MembershipError(
        payload.statusMessage ?? payload.errorMessage ?? "bKash returned no checkout URL.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    return { url: payload.bkashURL, providerReference: request.providerReference, gatewayPaymentId: payload.paymentID };
  }

  function toEvent(payment: PaymentResponse, fallbackStatus: NormalizedEvent["status"]): NormalizedEvent {
    if (!payment.merchantInvoiceNumber) {
      throw new MembershipError("bKash response has no merchant invoice number.", "MEMBERSHIP_VALIDATION_FAILED", 502);
    }

    const amount = Number(payment.amount);
    const completed = payment.statusCode === "0000" && payment.transactionStatus === "Completed";

    return {
      providerReference: payment.merchantInvoiceNumber,
      status: completed ? "confirmed" : fallbackStatus,
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
      currency: (payment.currency ?? "BDT").toUpperCase(),
      gatewayTrxId: payment.trxID,
    };
  }

  async function parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent> {
    // The callback arrives as a browser redirect; the route passes its query string as rawBody.
    const params = new URLSearchParams(input.rawBody);
    const paymentID = params.get("paymentID");
    const status = params.get("status");

    if (!paymentID) {
      throw new MembershipError("bKash callback is missing paymentID.", "MEMBERSHIP_VALIDATION_FAILED", 400);
    }

    if (status !== "success") {
      const current = await authed<PaymentResponse>("/payment/status", { paymentID });
      return toEvent(current, status === "cancel" ? "cancelled" : "failed");
    }

    let executed: PaymentResponse | undefined;
    try {
      executed = await authed<PaymentResponse>("/execute", { paymentID });
    } catch {
      executed = undefined; // network drop or ambiguous answer: fall through to the status query
    }

    if (executed?.statusCode === "0000" && executed.merchantInvoiceNumber) {
      return toEvent(executed, "failed");
    }

    // Execute failed or was already called (e.g. a refreshed callback): the status query is authoritative.
    const current = await authed<PaymentResponse>("/payment/status", { paymentID });
    return toEvent(current, "failed");
  }

  async function refund(request: RefundRequest): Promise<RefundResult> {
    const payload = await authed<RefundResponse>("/payment/refund", {
      paymentID: request.gatewayPaymentId,
      trxID: request.gatewayTrxId,
      amount: (request.amountMinor / 100).toFixed(2),
      currency: request.currency,
      reason: request.reason,
    });

    const amount = Number(payload.amount);
    const amountMinor = Number.isFinite(amount) ? Math.round(amount * 100) : request.amountMinor;

    // `0000` means bKash accepted this refund, even when `trxID` is absent. `2074` means the
    // transaction cannot be reversed because it is already fully refunded. Either one is settled
    // locally. Reporting them as a decline would clear the claim and the next call could refund again.
    if (payload.statusCode === "0000" || payload.statusCode === "2074") {
      return {
        providerReference: request.providerReference,
        refundReference: payload.trxID || request.gatewayTrxId,
        amountMinor,
        status: "refunded",
      };
    }

    // Any other parsed status is a refusal: the refund was not accepted, so the caller may retry.
    // Transport failures never reach this branch.
    throw new MembershipError(
      payload.statusMessage ?? payload.errorMessage ?? "bKash did not confirm the refund.",
      "MEMBERSHIP_REFUND_DECLINED",
      502,
    );
  }

  return { name: "bkash", createCheckout, parseWebhook, refund };
}
