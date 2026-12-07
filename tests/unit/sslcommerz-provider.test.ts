import { createSslCommerzProvider } from "@/src/modules/membership/infrastructure/providers/sslcommerz-provider";
import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";

const CONFIG = { storeId: "test-store", storePassword: "test-pass", baseUrl: "https://sandbox.sslcommerz.test" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("sslcommerz provider", () => {
  afterEach(() => {
    resetBreakers();
    resetBulkheads();
  });

  it("returns the gateway URL and sends the tran id", async () => {
    let sentBody = "";
    const provider = createSslCommerzProvider(CONFIG, async (_url, init) => {
      sentBody = String(init?.body ?? "");
      return jsonResponse({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.test/pay/abc" });
    });
    const result = await provider.createCheckout({
      paymentId: "pay-1",
      providerReference: "tran-1",
      amountMinor: 249900,
      currency: "BDT",
      planLabel: "Annual",
      successUrl: "https://okkhor.io/ok",
      failUrl: "https://okkhor.io/fail",
      cancelUrl: "https://okkhor.io/cancel",
      ipnUrl: "https://okkhor.io/ipn",
      customer: { name: "Rahim", phone: "01710000000" },
    });
    expect(result.url).toBe("https://sandbox.sslcommerz.test/pay/abc");
    expect(sentBody).toContain("tran_id=tran-1");
  });

  it("normalizes a validated callback to a confirmed event", async () => {
    const provider = createSslCommerzProvider(CONFIG, async () =>
      jsonResponse({ status: "VALID", tran_id: "tran-1", amount: "2499.00", currency: "BDT" }),
    );
    const event = await provider.parseWebhook({ rawBody: "val_id=v1&tran_id=tran-1", headers: {} });
    expect(event).toEqual({
      providerReference: "tran-1",
      status: "confirmed",
      amountMinor: 249900,
      currency: "BDT",
    });
  });
});
