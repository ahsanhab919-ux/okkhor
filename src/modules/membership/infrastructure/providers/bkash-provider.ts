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
import { logPaymentEvent } from "../payment-log";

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
  /** Per-request timeout; defaults to `BKASH_HTTP_TIMEOUT_MS` (10000ms). */
  timeoutMs?: number;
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

function readTimeout(): number {
  const raw = Number(process.env.BKASH_HTTP_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 10000;
}

/** Internal marker so `authed` can single out a 401 (refresh-and-retry) from other HTTP failures. */
class BkashHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BkashHttpError";
  }
}

function toMembershipError(error: unknown): MembershipError {
  if (error instanceof MembershipError) return error;
  if (error instanceof BkashHttpError) {
    return new MembershipError(
      `bKash rejected the request (${error.status}).`,
      "MEMBERSHIP_PROVIDER_INVALID",
      502,
    );
  }
  return new MembershipError("bKash could not be reached.", "MEMBERSHIP_PROVIDER_INVALID", 502);
}

// Retry policy is keyed by path (`D5`). `/create` is not idempotent and `/execute` already has its
// own one-shot status fallback in `parseWebhook`, so neither is retried here.
const RETRYABLE_PATHS = new Set(["/token/grant", "/payment/status", "/payment/query", "/payment/refund"]);
const MAX_ATTEMPTS = 3;
const BACKOFF_BASE_MS = 300;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number, cap: number): number {
  const base = BACKOFF_BASE_MS * 2 ** (attempt - 1);
  return Math.min(base + Math.floor(Math.random() * BACKOFF_BASE_MS), cap);
}

export function createBkashProvider(config: BkashConfig, fetchImpl: FetchLike = fetch): PaymentProvider {
  const checkoutBase = `${trimSlash(config.baseUrl)}/tokenized/checkout`;
  const cacheKey = `${checkoutBase}|${config.username}|${config.appKey}`;
  const timeoutMs = config.timeoutMs ?? readTimeout();

  async function fetchOnce(path: string, body: unknown, headers: Record<string, string>): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(`${checkoutBase}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) {
        throw new MembershipError("bKash timed out.", "MEMBERSHIP_PROVIDER_INVALID", 502);
      }
      throw new MembershipError("bKash could not be reached.", "MEMBERSHIP_PROVIDER_INVALID", 502);
    } finally {
      clearTimeout(timer);
    }
  }

  async function post<T extends BkashEnvelope>(
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ): Promise<T> {
    const attempts = RETRYABLE_PATHS.has(path) ? MAX_ATTEMPTS : 1;
    let lastError: unknown;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const startedAt = Date.now();
      let response: Response;
      try {
        response = await fetchOnce(path, body, headers);
      } catch (error) {
        lastError = error;
        logPaymentEvent("gateway_call", {
          provider: "bkash",
          path,
          attempt,
          outcome: "transport_error",
          durationMs: Date.now() - startedAt,
          level: "error",
        });
        if (attempt < attempts) {
          logPaymentEvent("gateway_retry", { provider: "bkash", path, attempt, outcome: "retry" });
          await sleep(backoffMs(attempt, timeoutMs));
          continue;
        }
        throw error;
      }

      const durationMs = Date.now() - startedAt;
      if (response.ok) {
        logPaymentEvent("gateway_call", { provider: "bkash", path, attempt, outcome: "ok", durationMs });
        return (await response.json()) as T;
      }

      const retryableStatus = response.status === 429 || response.status >= 500;
      logPaymentEvent("gateway_call", {
        provider: "bkash",
        path,
        attempt,
        outcome: `http_${response.status}`,
        durationMs,
        level: "error",
      });
      if (attempt < attempts && retryableStatus) {
        logPaymentEvent("gateway_retry", {
          provider: "bkash",
          path,
          attempt,
          outcome: "retry",
          status: response.status,
        });
        await sleep(backoffMs(attempt, timeoutMs));
        continue;
      }
      throw new BkashHttpError(response.status, `bKash rejected the request (${response.status}).`);
    }

    throw toMembershipError(lastError);
  }

  async function grantToken(): Promise<string> {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.token;
    }

    let payload: GrantResponse;
    try {
      payload = await post<GrantResponse>(
        "/token/grant",
        { app_key: config.appKey, app_secret: config.appSecret },
        { username: config.username, password: config.password },
      );
    } catch (error) {
      throw toMembershipError(error);
    }

    if (!payload.id_token) {
      throw new MembershipError(
        payload.statusMessage ?? payload.errorMessage ?? "bKash did not issue an access token.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const ttlMs = (Number(payload.expires_in) || 3600) * 1000;
    tokenCache.set(cacheKey, { token: payload.id_token, expiresAt: Date.now() + ttlMs - TOKEN_SAFETY_MS });
    logPaymentEvent("token_granted", { provider: "bkash", outcome: "ok" });
    return payload.id_token;
  }

  async function authed<T extends BkashEnvelope>(path: string, body: unknown): Promise<T> {
    const token = await grantToken();
    try {
      return await post<T>(path, body, { Authorization: token, "X-APP-Key": config.appKey });
    } catch (error) {
      if (error instanceof BkashHttpError && error.status === 401) {
        tokenCache.delete(cacheKey);
        logPaymentEvent("token_refreshed", { provider: "bkash", path, outcome: "refresh" });
        const fresh = await grantToken();
        return await post<T>(path, body, { Authorization: fresh, "X-APP-Key": config.appKey });
      }
      throw toMembershipError(error);
    }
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

    logPaymentEvent("checkout_created", {
      provider: "bkash",
      providerReference: request.providerReference,
      gatewayPaymentId: payload.paymentID,
      outcome: "ok",
    });

    return {
      url: payload.bkashURL,
      providerReference: request.providerReference,
      gatewayPaymentId: payload.paymentID,
    };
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

  function toQueryEvent(payment: PaymentResponse): NormalizedEvent {
    if (!payment.merchantInvoiceNumber) {
      throw new MembershipError("bKash response has no merchant invoice number.", "MEMBERSHIP_VALIDATION_FAILED", 502);
    }
    const amount = Number(payment.amount);
    const status: NormalizedEvent["status"] =
      payment.statusCode === "0000" && payment.transactionStatus === "Completed"
        ? "confirmed"
        : payment.transactionStatus === "Cancelled"
          ? "cancelled"
          : payment.transactionStatus === "Failed"
            ? "failed"
            : "pending";
    return {
      providerReference: payment.merchantInvoiceNumber,
      status,
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
      currency: (payment.currency ?? "BDT").toUpperCase(),
      gatewayTrxId: payment.trxID,
    };
  }

  async function queryPayment(gatewayPaymentId: string): Promise<NormalizedEvent> {
    const current = await authed<PaymentResponse>("/payment/query", { paymentID: gatewayPaymentId });
    return toQueryEvent(current);
  }

  async function refund(request: RefundRequest): Promise<RefundResult> {
    const payload = await authed<RefundResponse>("/payment/refund", {
      paymentID: request.gatewayPaymentId,
      trxID: request.gatewayTrxId,
      amount: (request.amountMinor / 100).toFixed(2),
      currency: request.currency,
      reason: request.reason,
    });

    if (payload.statusCode !== "0000" || !payload.trxID) {
      throw new MembershipError(
        payload.statusMessage ?? payload.errorMessage ?? "bKash did not confirm the refund.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const amount = Number(payload.amount);
    return {
      providerReference: request.providerReference,
      refundReference: payload.trxID,
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : request.amountMinor,
      status: "refunded",
    };
  }

  return { name: "bkash", createCheckout, parseWebhook, queryPayment, refund };
}
