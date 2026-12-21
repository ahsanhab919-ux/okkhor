// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  extractTurnstileToken,
  verifyTurnstileToken,
} from "@/src/modules/platform/application/turnstile-verify";

describe("Cloudflare Turnstile Siteverify", () => {
  const originalSecret = process.env.TURNSTILE_SECRET;
  const originalHostnames = process.env.TURNSTILE_HOSTNAMES;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET;
    else process.env.TURNSTILE_SECRET = originalSecret;
    if (originalHostnames === undefined) delete process.env.TURNSTILE_HOSTNAMES;
    else process.env.TURNSTILE_HOSTNAMES = originalHostnames;
  });

  it("extracts turnstileToken or cf-turnstile-response safely", () => {
    expect(extractTurnstileToken({ turnstileToken: "tok-1" })).toBe("tok-1");
    expect(extractTurnstileToken({ "cf-turnstile-response": "tok-2" })).toBe("tok-2");
    expect(extractTurnstileToken({})).toBeUndefined();
  });

  it("skips verification when TURNSTILE_SECRET is unset", async () => {
    delete process.env.TURNSTILE_SECRET;
    const result = await verifyTurnstileToken({ token: undefined, expectedAction: "signup" });
    expect(result).toEqual({ ok: true, skipped: true });
  });

  it("fails closed when secret is set and token is missing", async () => {
    process.env.TURNSTILE_SECRET = "test-secret";
    process.env.TURNSTILE_HOSTNAMES = "qa.okkhor.io";
    const result = await verifyTurnstileToken({ token: "", expectedAction: "signup" });
    expect(result.ok).toBe(false);
  });

  it("accepts a valid Siteverify response matching action and hostname", async () => {
    process.env.TURNSTILE_SECRET = "test-secret";
    process.env.TURNSTILE_HOSTNAMES = "qa.okkhor.io,okkhor.io";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: true, action: "scholar_verify", hostname: "qa.okkhor.io" }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const result = await verifyTurnstileToken({
      token: "valid-token",
      expectedAction: "scholar_verify",
      remoteIp: "203.0.113.10",
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects mismatched action or unapproved hostname", async () => {
    process.env.TURNSTILE_SECRET = "test-secret";
    process.env.TURNSTILE_HOSTNAMES = "okkhor.io";
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, action: "login", hostname: "okkhor.io" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, action: "signup", hostname: "localhost" }), {
          status: 200,
        }),
      );

    const badAction = await verifyTurnstileToken({ token: "t1", expectedAction: "signup" });
    const badHost = await verifyTurnstileToken({ token: "t2", expectedAction: "signup" });
    expect(badAction.ok).toBe(false);
    expect(badHost.ok).toBe(false);
  });
});
