// @vitest-environment node
import { describe, expect, it } from "vitest";

import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";
import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { localeRewriteFilter } from "@/src/modules/gateway/filters/locale-rewrite-filter";

function makeContext(pathname: string, overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "GET",
    pathname,
    search: "",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-42",
    ...overrides,
  };
}

describe("localeRewriteFilter", () => {
  it("is a pre filter ordered between authGate and the post filters", () => {
    expect(localeRewriteFilter.phase).toBe("pre");
    expect(localeRewriteFilter.order).toBe(40);
    expect(localeRewriteFilter.name).toBe("localeRewrite");
  });

  it.each([
    ["/archive", "/en/archive"],
    ["/", "/en"],
    ["/topics", "/en/topics"],
    ["/u/scholar-1", "/en/u/scholar-1"],
    ["/learning", "/en/learning"],
    ["/search", "/en/search"],
  ])("rewrites the unprefixed public path %s to %s", async (pathname, expected) => {
    const ctx = makeContext(pathname);
    await runEdgePipeline(ctx, [localeRewriteFilter]);
    expect(ctx.pathname).toBe(expected);
  });

  it.each([["/en/archive"], ["/bn/topics"], ["/en"]])(
    "leaves the already-prefixed path %s untouched",
    async (pathname) => {
      const ctx = makeContext(pathname);
      await runEdgePipeline(ctx, [localeRewriteFilter]);
      expect(ctx.pathname).toBe(pathname);
    },
  );

  it.each([
    ["/api/health"],
    ["/admin-console/scholars"],
    ["/auth/signin"],
    ["/scholar-os/analytics"],
    ["/studio/new"],
    ["/admin/content"],
    ["/sitemap.xml"],
    ["/manifest.webmanifest"],
    ["/well-known/jwks.json"],
    ["/.well-known/jwks.json"],
  ])("leaves the non-localized path %s untouched", async (pathname) => {
    const ctx = makeContext(pathname);
    await runEdgePipeline(ctx, [localeRewriteFilter]);
    expect(ctx.pathname).toBe(pathname);
  });
});
