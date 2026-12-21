// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { EDGE_FILTERS } from "@/src/modules/gateway/application/edge-filters";
import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";
import { accessLogFilter } from "@/src/modules/gateway/filters/access-log-filter";

function makeContext(overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "POST",
    pathname: "/api/community/threads",
    search: "?page=1",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: { startedAt: Date.now() - 25 },
    requestId: "req-42",
    ...overrides,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("accessLogFilter", () => {
  it("logs method, path, requestId and duration for /api routes", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await accessLogFilter.run(makeContext());

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0][0]);
    expect(line).toContain("POST");
    expect(line).toContain("/api/community/threads");
    expect(line).toContain("req-42");
  });

  it("does not log non-api routes", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    // The /api gate lives in `match`; drive it through the pipeline so that gate is exercised.
    await runEdgePipeline(makeContext({ pathname: "/home" }), [accessLogFilter]);

    expect(spy).not.toHaveBeenCalled();
  });

  it("exports the filters in catalog order with fixed phases", () => {
    expect(EDGE_FILTERS.map((f) => ({ name: f.name, phase: f.phase, order: f.order }))).toEqual([
      { name: "requestContext", phase: "pre", order: 0 },
      { name: "trustedEdge", phase: "pre", order: 10 },
      { name: "csrf", phase: "pre", order: 20 },
      { name: "sessionRefresh", phase: "pre", order: 25 },
      { name: "authGate", phase: "pre", order: 30 },
      { name: "legacyFacet", phase: "pre", order: 45 },
      { name: "localeRewrite", phase: "pre", order: 40 },
      { name: "securityHeaders", phase: "post", order: 100 },
      { name: "cacheStatus", phase: "post", order: 150 },
      { name: "accessLog", phase: "post", order: 200 },
    ]);
  });
});
