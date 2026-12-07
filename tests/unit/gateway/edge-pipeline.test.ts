// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import type { EdgeFilter } from "@/src/modules/gateway/domain/edge-filter";
import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";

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

function filter(partial: Partial<EdgeFilter> & Pick<EdgeFilter, "name" | "phase" | "order">): EdgeFilter {
  return { match: () => true, run: () => {}, ...partial };
}

describe("runEdgePipeline", () => {
  it("runs pre filters in ascending order", async () => {
    const seen: string[] = [];
    const outcome = await runEdgePipeline(makeContext(), [
      filter({ name: "c", phase: "pre", order: 20, run: () => { seen.push("c"); } }),
      filter({ name: "a", phase: "pre", order: 0, run: () => { seen.push("a"); } }),
      filter({ name: "b", phase: "pre", order: 10, run: () => { seen.push("b"); } }),
    ]);

    expect(seen).toEqual(["a", "b", "c"]);
    expect(outcome).toEqual({ kind: "continue" });
  });

  it("skips a filter whose match returns false", async () => {
    const run = vi.fn();
    await runEdgePipeline(makeContext(), [
      filter({ name: "skipped", phase: "pre", order: 0, match: () => false, run }),
    ]);

    expect(run).not.toHaveBeenCalled();
  });

  it("short-circuits when a pre filter responds, skipping later pre filters", async () => {
    const later = vi.fn();
    const outcome = await runEdgePipeline(makeContext(), [
      filter({
        name: "stop",
        phase: "pre",
        order: 0,
        run: () => ({ kind: "respond", response: { status: 403 } }),
      }),
      filter({ name: "later", phase: "pre", order: 10, run: later }),
    ]);

    expect(outcome).toEqual({ kind: "respond", response: { status: 403 } });
    expect(later).not.toHaveBeenCalled();
  });

  it("runs post filters after pre filters and after a short-circuit", async () => {
    const seen: string[] = [];
    await runEdgePipeline(makeContext(), [
      filter({ name: "pre", phase: "pre", order: 0, run: () => { seen.push("pre"); } }),
      filter({ name: "post", phase: "post", order: 100, run: () => { seen.push("post"); } }),
    ]);

    expect(seen).toEqual(["pre", "post"]);
  });

  it("isolates a throwing pre filter as a 500 EDGE_FILTER_FAILED envelope", async () => {
    const outcome = await runEdgePipeline(makeContext(), [
      filter({ name: "boom", phase: "pre", order: 0, run: () => { throw new Error("bad filter"); } }),
    ]);

    expect(outcome.kind).toBe("respond");
    if (outcome.kind === "respond") {
      expect(outcome.response.status).toBe(500);
      expect(outcome.response.body).toMatchObject({
        error: { code: "EDGE_FILTER_FAILED", requestId: "req-1" },
      });
    }
  });

  it("records the filters it ran on ctx.meta.filtersRun", async () => {
    const ctx = makeContext();
    await runEdgePipeline(ctx, [
      filter({ name: "a", phase: "pre", order: 0 }),
      filter({ name: "b", phase: "post", order: 100 }),
    ]);

    expect(ctx.meta.filtersRun).toEqual(["a", "b"]);
  });
});
