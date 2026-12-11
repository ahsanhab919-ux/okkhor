// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import {
  toEdgeContext,
  toNextResponse,
} from "@/src/modules/gateway/infrastructure/next-edge-adapter";

describe("next-edge-adapter", () => {
  it("maps a NextRequest to an EdgeContext with clientIp and requestId", () => {
    const request = new NextRequest("https://okkhor.io/api/health", {
      headers: { "cf-connecting-ip": "9.9.9.9" },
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
});
