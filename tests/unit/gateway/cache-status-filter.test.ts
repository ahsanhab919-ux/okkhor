// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { cacheStatusFilter } from "@/src/modules/gateway/filters/cache-status-filter";
import { CACHE_STATUS_HEADER } from "@/src/modules/platform/domain/cache-status";

function makeContext(overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "GET",
    pathname: "/",
    search: "",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-1",
    ...overrides,
  };
}

describe("cacheStatusFilter", () => {
  it("stamps MISS with the lane for a cacheable public route", async () => {
    const ctx = makeContext({ pathname: "/content/abc" });

    await cacheStatusFilter.run(ctx);

    expect(ctx.responseHeaders[CACHE_STATUS_HEADER]).toBe("B; MISS");
  });

  it("stamps BYPASS for a lane that is never cached", async () => {
    const ctx = makeContext({ pathname: "/account/preferences" });

    await cacheStatusFilter.run(ctx);

    expect(ctx.responseHeaders[CACHE_STATUS_HEADER]).toBe("D; BYPASS; reason=uncacheable-lane");
  });

  it("defers to a status an earlier filter already resolved", async () => {
    const ctx = makeContext({ meta: { cacheStatus: { lane: "B", status: "HIT" } } });

    await cacheStatusFilter.run(ctx);

    expect(ctx.responseHeaders[CACHE_STATUS_HEADER]).toBe("B; HIT");
  });

  it("does not match an api route", () => {
    expect(cacheStatusFilter.match(makeContext({ pathname: "/api/metrics" }))).toBe(false);
  });
});
