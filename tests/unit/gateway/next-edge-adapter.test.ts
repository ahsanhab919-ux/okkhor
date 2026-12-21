// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import {
  edgeClientIp,
  toEdgeContext,
  toNextResponse,
} from "@/src/modules/gateway/infrastructure/next-edge-adapter";

describe("edgeClientIp", () => {
  it("uses the CF header when the peer is a verified Cloudflare edge", () => {
    const request = new NextRequest("https://okkhor.io/api/health", {
      headers: { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "173.245.48.1" },
    });

    expect(edgeClientIp(request)).toBe("203.0.113.7");
  });

  it("ignores a spoofed cf-connecting-ip when the peer is not a Cloudflare range", () => {
    const request = new NextRequest("https://okkhor.io/api/health", {
      headers: { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "198.51.100.9" },
    });

    expect(edgeClientIp(request)).toBe("198.51.100.9");
  });

  it("prefers the socket peer (request.ip) over the x-real-ip fallback", () => {
    const request = new NextRequest("https://okkhor.io/api/health", {
      headers: { "x-real-ip": "198.51.100.9" },
    });
    Object.defineProperty(request, "ip", { value: "203.0.113.50", configurable: true });

    expect(edgeClientIp(request)).toBe("203.0.113.50");
  });

  it("returns an empty string when neither a peer nor a CF header resolves", () => {
    expect(edgeClientIp(new NextRequest("https://okkhor.io/api/health"))).toBe("");
  });
});

describe("next-edge-adapter", () => {
  it("maps a NextRequest to an EdgeContext with clientIp and requestId", () => {
    const request = new NextRequest("https://okkhor.io/api/health", {
      headers: { "cf-connecting-ip": "9.9.9.9", "x-real-ip": "173.245.48.1" },
    });

    const ctx = toEdgeContext(request);

    expect(ctx.method).toBe("GET");
    expect(ctx.pathname).toBe("/api/health");
    expect(ctx.host).toBe("okkhor.io");
    expect(ctx.origin).toBe("https://okkhor.io");
    expect(ctx.clientIp).toBe("9.9.9.9");
    expect(typeof ctx.requestId).toBe("string");
    expect(ctx.requestId.length).toBeGreaterThan(0);
  });

  it("applies ctx.responseHeaders and echoes x-request-id on a continue outcome", () => {
    const request = new NextRequest("https://okkhor.io/");
    const ctx = toEdgeContext(request);
    ctx.responseHeaders["x-test"] = "1";

    const response = toNextResponse(ctx, { kind: "continue" });

    expect(response.headers.get("x-test")).toBe("1");
    expect(response.headers.get("x-request-id")).toBe(ctx.requestId);
  });

  it("emits a JSON response for a respond outcome", async () => {
    const request = new NextRequest("https://okkhor.io/");
    const ctx = toEdgeContext(request);

    const response = toNextResponse(ctx, {
      kind: "respond",
      response: { status: 403, body: { error: { code: "X", message: "m", requestId: ctx.requestId } } },
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "X" } });
  });

  it("emits a redirect for a respond outcome carrying redirectTo", () => {
    const request = new NextRequest("https://okkhor.io/studio");
    const ctx = toEdgeContext(request);

    const response = toNextResponse(ctx, {
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth" },
    });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://okkhor.io/auth");
  });

  it("rewrites the downstream path when a filter normalized it", async () => {
    const request = new NextRequest("https://okkhor.io/archive?tag=lothal");
    const ctx = toEdgeContext(request);
    ctx.pathname = "/en/archive";

    const response = toNextResponse(ctx, { kind: "continue" });

    expect(response.headers.get("x-middleware-rewrite")).toBe("https://okkhor.io/en/archive?tag=lothal");
    expect(response.headers.get("x-middleware-next")).toBeNull();
  });

  it("forwards x-nonce and CSP headers on both next and rewrite outcomes", () => {
    const policy = "default-src 'self'; script-src 'self' 'nonce-deadbeef' 'strict-dynamic'";

    const nextCtx = toEdgeContext(new NextRequest("https://okkhor.io/en/archive"));
    nextCtx.forwardedRequestHeaders["x-nonce"] = "deadbeef";
    nextCtx.forwardedRequestHeaders["content-security-policy"] = policy;
    const nextRes = toNextResponse(nextCtx, { kind: "continue" });
    expect(nextRes.headers.get("x-middleware-request-x-nonce")).toBe("deadbeef");
    expect(nextRes.headers.get("x-middleware-request-content-security-policy")).toBe(policy);

    const rewriteCtx = toEdgeContext(new NextRequest("https://okkhor.io/"));
    rewriteCtx.pathname = "/en";
    rewriteCtx.forwardedRequestHeaders["x-nonce"] = "deadbeef";
    rewriteCtx.forwardedRequestHeaders["content-security-policy"] = policy;
    const rewriteRes = toNextResponse(rewriteCtx, { kind: "continue" });
    expect(rewriteRes.headers.get("x-middleware-request-x-nonce")).toBe("deadbeef");
    expect(rewriteRes.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  });
});
