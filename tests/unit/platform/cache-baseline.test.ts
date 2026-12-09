// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  buildBaselineReport,
  collectBaseline,
  type BaselineSample,
} from "@/src/modules/platform/application/cache-baseline";

describe("buildBaselineReport", () => {
  it("counts samples per lane and folds unlabelled ones into unknown", () => {
    const samples: BaselineSample[] = [
      { path: "/", status: 200, ttfbMs: 10, cache: { lane: "B", status: "MISS", surrogateKeys: [] } },
      { path: "/archive", status: 200, ttfbMs: 20, cache: { lane: "C", status: "MISS", surrogateKeys: [] } },
      { path: "/x", status: 404, ttfbMs: 5, cache: null },
    ];

    expect(buildBaselineReport(samples, "2026-12-09T00:00:00.000Z").byLane).toEqual({
      B: 1,
      C: 1,
      unknown: 1,
    });
  });
});

describe("collectBaseline", () => {
  it("records the status, ttfb and parsed cache header for each route", async () => {
    const response = {
      status: 200,
      headers: { get: (name: string) => (name === "x-ok-cache" ? "B; MISS" : null) },
    };
    const clock = [100, 130];

    const samples = await collectBaseline(
      "https://okkhor.io",
      ["/"],
      async () => response,
      () => clock.shift() ?? 0,
    );

    expect(samples).toEqual([
      { path: "/", status: 200, ttfbMs: 30, cache: { lane: "B", status: "MISS", surrogateKeys: [] } },
    ]);
  });
});
