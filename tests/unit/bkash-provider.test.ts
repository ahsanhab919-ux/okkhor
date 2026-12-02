import {
  createBkashProvider,
  resetBkashTokenCacheForTesting,
} from "@/src/modules/membership/infrastructure/providers/bkash-provider";

const CONFIG = {
  baseUrl: "https://tokenized.sandbox.bkash.test/v1.2.0-beta",
  username: "user",
  password: "pass",
  appKey: "key",
  appSecret: "secret",
  timeoutMs: 50,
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

  it("rejects a callback without a paymentID", async () => {
    const { fetchImpl } = fakeBkash({});
    await expect(
      createBkashProvider(CONFIG, fetchImpl).parseWebhook({ rawBody: "status=success", headers: {} }),
    ).rejects.toThrow(/paymentID/);
  });

  it("aborts a hung call at the timeout", async () => {
    const fetchImpl = (async (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })) as typeof fetch;
    await expect(
      createBkashProvider({ ...CONFIG, timeoutMs: 20 }, fetchImpl).createCheckout(REQUEST),
    ).rejects.toThrow(/timed out/i);
  });

  it("retries a read-safe status query on 5xx then succeeds", async () => {
    let queryCalls = 0;
    const fetchImpl = (async (url: string | URL | Request) => {
      const path = String(url).replace(`${CONFIG.baseUrl}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok-1", expires_in: 3600 });
      }
      if (path === "/payment/query") {
        queryCalls += 1;
        return queryCalls === 1 ? jsonResponse({ statusCode: "9999" }, 503) : jsonResponse(COMPLETED);
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    }) as typeof fetch;

    const event = await createBkashProvider(CONFIG, fetchImpl).queryPayment!("P1");
    expect(event.status).toBe("confirmed");
    expect(queryCalls).toBe(2);
  });

  it("never retries /create", async () => {
    let createCalls = 0;
    const fetchImpl = (async (url: string | URL | Request) => {
      const path = String(url).replace(`${CONFIG.baseUrl}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok-1", expires_in: 3600 });
      }
      if (path === "/create") {
        createCalls += 1;
        return jsonResponse({ statusCode: "9999" }, 500);
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    }) as typeof fetch;

    await expect(createBkashProvider(CONFIG, fetchImpl).createCheckout(REQUEST)).rejects.toThrow(/rejected/i);
    expect(createCalls).toBe(1);
  });

  it("refreshes the token once on a 401", async () => {
    let grantCalls = 0;
    let createCalls = 0;
    const fetchImpl = (async (url: string | URL | Request) => {
      const path = String(url).replace(`${CONFIG.baseUrl}/tokenized/checkout`, "");
      if (path === "/token/grant") {
        grantCalls += 1;
        return jsonResponse({ statusCode: "0000", id_token: `tok-${grantCalls}`, expires_in: 3600 });
      }
      if (path === "/create") {
        createCalls += 1;
        return createCalls === 1
          ? jsonResponse({ statusCode: "9999" }, 401)
          : jsonResponse({ statusCode: "0000", paymentID: "P1", bkashURL: "https://sandbox.bkash.test/pay/P1" });
      }
      return jsonResponse({ statusCode: "9999" }, 404);
    }) as typeof fetch;

    const result = await createBkashProvider(CONFIG, fetchImpl).createCheckout(REQUEST);
    expect(result.gatewayPaymentId).toBe("P1");
    expect(grantCalls).toBe(2);
    expect(createCalls).toBe(2);
  });
});
