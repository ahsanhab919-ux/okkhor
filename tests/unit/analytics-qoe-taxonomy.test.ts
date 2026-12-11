import { describe, expect, it } from "vitest";

import { providerToLane, QOE_LANES } from "@/src/modules/analytics/domain/qoe-types";

describe("the QoE lane vocabulary", () => {
  it("names exactly the two instrumented delivery lanes", () => {
    expect(QOE_LANES).toEqual(["hls", "stream"]);
  });

  it("maps a provider to the lane it is served on", () => {
    expect(providerToLane("hls")).toBe("hls");
    expect(providerToLane("stream")).toBe("stream");
  });

  it("has no lane for an uninstrumented provider", () => {
    expect(providerToLane("url")).toBeNull();
    expect(providerToLane(undefined)).toBeNull();
    expect(providerToLane(null)).toBeNull();
  });
});
