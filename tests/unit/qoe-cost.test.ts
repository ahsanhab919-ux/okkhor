import { describe, expect, it } from "vitest";

import { deliveredHourCost, laneCost } from "@/src/modules/analytics/domain/qoe-cost";

const RATES = { r2EgressUsdPerGb: 0.01, streamUsdPerMinute: 0.005 };

describe("laneCost", () => {
  it("prices the R2 lane by delivered gigabytes", () => {
    // 2 GB × $0.01 = $0.02
    expect(laneCost("hls", { deliveredBytes: 2_000_000_000, deliveredSeconds: 600 }, RATES)).toBeCloseTo(
      0.02,
      10,
    );
  });

  it("prices the Stream lane by delivered minutes", () => {
    // 600 s = 10 min × $0.005 = $0.05
    expect(laneCost("stream", { deliveredBytes: 0, deliveredSeconds: 600 }, RATES)).toBeCloseTo(0.05, 10);
  });
});

describe("deliveredHourCost", () => {
  it("divides a lane's cost by its delivered hours", () => {
    // 3600 s = 1 h, 1 GB on the R2 lane = $0.01 → $0.01/h
    expect(
      deliveredHourCost("hls", { deliveredBytes: 1_000_000_000, deliveredSeconds: 3600 }, RATES),
    ).toBeCloseTo(0.01, 10);
  });

  it("reads as 0 for an empty window rather than NaN", () => {
    expect(deliveredHourCost("stream", { deliveredBytes: 0, deliveredSeconds: 0 }, RATES)).toBe(0);
  });
});
