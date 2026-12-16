import { NextRequest } from "next/server";

import { GET } from "@/app/api/health/egress/route";

function request(query = "") {
  return new NextRequest(`http://localhost/api/health/egress${query}`);
}

describe("GET /api/health/egress payment-gateway egress diagnostic", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it("serves the echo control without touching the network", async () => {
    process.env.BKASH_BASE_URL = "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const response = await GET(request("?step=echo"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.steps).toEqual(["echo"]);
    expect(body.dns).toBeUndefined();
    expect(body.tcp).toBeUndefined();
    expect(body.grant).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports credential presence as booleans and never leaks a value", async () => {
    process.env.BKASH_BASE_URL = "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
    process.env.BKASH_USERNAME = "sandboxTokenizedUser02";
    process.env.BKASH_APP_KEY = "app-key-value";
    process.env.BKASH_APP_SECRET = "app-secret-value";
    delete process.env.BKASH_PASSWORD;

    const body = await (await GET(request("?step=echo"))).json();

    expect(body.credentials).toEqual({ username: true, password: false, appKey: true, appSecret: true });

    const serialized = JSON.stringify(body);

    expect(serialized).not.toContain("sandboxTokenizedUser02");
    expect(serialized).not.toContain("app-secret-value");
  });

  it("explains a missing base URL instead of probing", async () => {
    delete process.env.BKASH_BASE_URL;

    const body = await (await GET(request())).json();

    expect(body.target).toBeNull();
    expect(body.baseConfigured).toBe(false);
    expect(body.error).toEqual(expect.any(String));
    expect(body.dns).toBeUndefined();
  });

  it("surfaces the raw fetch failure for the grant step", async () => {
    process.env.BKASH_BASE_URL = "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
    const failure = Object.assign(new TypeError("fetch failed"), {
      code: "ECONNRESET",
      cause: new Error("read ECONNRESET"),
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));

    const body = await (await GET(request("?step=grant"))).json();

    expect(body.grant.ok).toBe(false);
    expect(body.grant.error).toContain("ECONNRESET");
    expect(body.grant.cause).toContain("ECONNRESET");
    // A narrowed probe must not silently run the other layers.
    expect(body.dns).toBeUndefined();
    expect(body.tcp).toBeUndefined();
  });

  it("reports the gateway status code when the grant succeeds", async () => {
    process.env.BKASH_BASE_URL = "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ status: 200, json: async () => ({ statusCode: "0000" }) }),
    );

    const body = await (await GET(request("?step=grant"))).json();

    expect(body.grant).toMatchObject({ ok: true, status: 200, statusCode: "0000" });
  });
});
