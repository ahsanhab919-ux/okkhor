import {
  createBkashProvider,
  resetBkashTokenCacheForTesting,
} from "@/src/modules/membership/infrastructure/providers/bkash-provider";
import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";

const CONFIG = {
  baseUrl: "https://tokenized.sandbox.bkash.test/v1.2.0-beta",
  username: "user",
  password: "pass",
  appKey: "key",
  appSecret: "secret",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Call = { path: string; body: Record<string, unknown>; headers: Record<string, string> };

function fakeBkash(routes: Record<string, (body: Record<string, unknown>) => unknown>) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace(`${CONFIG.baseUrl}/tokenized/checkout`, "");
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ path, body, headers: (init?.headers ?? {}) as Record<string, string> });
    if (path === "/token/grant") {
      return jsonResponse({ statusCode: "0000", id_token: "tok-1", expires_in: 3600 });
    }
    const handler = routes[path];
    return handler ? jsonResponse(handler(body)) : jsonResponse({ statusCode: "9999" }, 404);
  };
  return { calls, fetchImpl: fetchImpl as typeof fetch };
}

const REQUEST = {
  paymentId: "pay-1",
  providerReference: "bkash-pay-1",
  amountMinor: 249900,
  currency: "BDT",
  planLabel: "Annual",
  successUrl: "https://okkhor.io/ok",
  failUrl: "https://okkhor.io/fail",
  cancelUrl: "https://okkhor.io/cancel",
  ipnUrl: "https://okkhor.io/api/payments/webhooks/bkash",
  customer: { name: "Rahim", phone: "01770618575" },
};

const COMPLETED = {
  statusCode: "0000",
  transactionStatus: "Completed",
  merchantInvoiceNumber: "bkash-pay-1",
  amount: "2499.00",
  currency: "BDT",
};

describe("bkash provider", () => {
  beforeEach(() => resetBkashTokenCacheForTesting());

  afterEach(() => {
    resetBreakers();
    resetBulkheads();
  });

  it("grants a token and creates a checkout with the invoice and callback", async () => {
    const { calls, fetchImpl } = fakeBkash({
      "/create": () => ({ statusCode: "0000", paymentID: "P1", bkashURL: "https://sandbox.bkash.test/pay/P1" }),
    });
    const result = await createBkashProvider(CONFIG, fetchImpl).createCheckout(REQUEST);

    expect(result).toEqual({
      url: "https://sandbox.bkash.test/pay/P1",
      providerReference: "bkash-pay-1",
      gatewayPaymentId: "P1",
    });
    const create = calls.find((call) => call.path === "/create");
    expect(create?.body).toMatchObject({
      mode: "0011",
      intent: "sale",
      amount: "2499.00",
      currency: "BDT",
      merchantInvoiceNumber: "bkash-pay-1",
      callbackURL: REQUEST.ipnUrl,
    });
    expect(create?.headers).toMatchObject({ Authorization: "tok-1", "X-APP-Key": "key" });
  });

  it("reuses the cached token across calls", async () => {
    const { calls, fetchImpl } = fakeBkash({
      "/create": () => ({ statusCode: "0000", paymentID: "P1", bkashURL: "https://x" }),
    });
    const provider = createBkashProvider(CONFIG, fetchImpl);
    await provider.createCheckout(REQUEST);
    await provider.createCheckout(REQUEST);
    expect(calls.filter((call) => call.path === "/token/grant")).toHaveLength(1);
  });

  it("rejects non-BDT currency", async () => {
    const { fetchImpl } = fakeBkash({});
    await expect(createBkashProvider(CONFIG, fetchImpl).createCheckout({ ...REQUEST, currency: "USD" })).rejects.toThrow(
      /BDT/,
    );
  });

  it("executes a successful callback and confirms from bKash's response", async () => {
    const { calls, fetchImpl } = fakeBkash({ "/execute": () => COMPLETED });
    const event = await createBkashProvider(CONFIG, fetchImpl).parseWebhook({
      rawBody: "paymentID=P1&status=success",
      headers: {},
    });
    expect(event).toEqual({ providerReference: "bkash-pay-1", status: "confirmed", amountMinor: 249900, currency: "BDT" });
    expect(calls.find((call) => call.path === "/execute")?.body).toEqual({ paymentID: "P1" });
  });

  it("falls back to the status query when execute was already called", async () => {
    const { fetchImpl } = fakeBkash({
      "/execute": () => ({ statusCode: "2117", statusMessage: "Payment execution already been called" }),
      "/payment/status": () => COMPLETED,
    });
    const event = await createBkashProvider(CONFIG, fetchImpl).parseWebhook({
      rawBody: "paymentID=P1&status=success",
      headers: {},
    });
    expect(event.status).toBe("confirmed");
  });

  it("does not trust a forged success status", async () => {
    const { fetchImpl } = fakeBkash({
      "/execute": () => ({ statusCode: "2056", statusMessage: "Invalid Payment State" }),
      "/payment/status": () => ({ ...COMPLETED, statusCode: "0000", transactionStatus: "Initiated" }),
    });
    const event = await createBkashProvider(CONFIG, fetchImpl).parseWebhook({
      rawBody: "paymentID=P1&status=success",
      headers: {},
    });
    expect(event.status).toBe("failed");
  });

  it("maps a cancelled callback to cancelled", async () => {
    const { fetchImpl } = fakeBkash({
      "/payment/status": () => ({ ...COMPLETED, transactionStatus: "Cancelled" }),
    });
    const event = await createBkashProvider(CONFIG, fetchImpl).parseWebhook({
      rawBody: "paymentID=P1&status=cancel",
      headers: {},
    });
    expect(event.status).toBe("cancelled");
  });

  const REFUND_REQUEST = {
    gatewayPaymentId: "P1",
    gatewayTrxId: "TRX1",
    providerReference: "bkash-pay-1",
    amountMinor: 249900,
    currency: "BDT",
    reason: "duplicate",
  };

  it("reports a parsed refund refusal as a decline, not a transport failure", async () => {
    const { fetchImpl } = fakeBkash({
      "/payment/refund": () => ({ statusCode: "2072", statusMessage: "Refund amount not valid" }),
    });

    await expect(
      createBkashProvider(CONFIG, fetchImpl).refund?.(REFUND_REQUEST),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_REFUND_DECLINED" });
  });

  it("treats a successful refund body without a refund trx id as settled", async () => {
    const { fetchImpl } = fakeBkash({
      "/payment/refund": () => ({ statusCode: "0000", statusMessage: "Successful" }),
    });

    await expect(createBkashProvider(CONFIG, fetchImpl).refund?.(REFUND_REQUEST)).resolves.toMatchObject({
      status: "refunded",
      refundReference: "TRX1",
    });
  });

  it("treats an already-reversed refund as settled instead of a decline", async () => {
    const { fetchImpl } = fakeBkash({
      "/payment/refund": () => ({
        statusCode: "2074",
        statusMessage: "The transaction cannot be reversed",
      }),
    });

    await expect(createBkashProvider(CONFIG, fetchImpl).refund?.(REFUND_REQUEST)).resolves.toMatchObject({
      status: "refunded",
      refundReference: "TRX1",
    });
  });

  it("rejects a callback without a paymentID", async () => {
    const { fetchImpl } = fakeBkash({});
    await expect(
      createBkashProvider(CONFIG, fetchImpl).parseWebhook({ rawBody: "status=success", headers: {} }),
    ).rejects.toThrow(/paymentID/);
  });
});
