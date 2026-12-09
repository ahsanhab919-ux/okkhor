// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  CACHE_STATUS_HEADER,
  formatCacheStatus,
  parseCacheStatus,
} from "@/src/modules/platform/domain/cache-status";

describe("formatCacheStatus", () => {
  it("names the lane and status alone when the response holds no keys", () => {
    expect(formatCacheStatus({ lane: "D", status: "BYPASS" })).toBe("D; BYPASS");
  });

  it("sorts and de-duplicates the surrogate keys", () => {
    expect(
      formatCacheStatus({
        lane: "A",
        status: "HIT",
        surrogateKeys: ["list:archive", "item:1", "item:1"],
      }),
    ).toBe("A; HIT; keys=item:1,list:archive");
  });

  it("appends the bypass reason after the keys", () => {
    expect(formatCacheStatus({ lane: "D", status: "BYPASS", bypassReason: "session" })).toBe(
      "D; BYPASS; reason=session",
    );
  });
});

describe("CACHE_STATUS_HEADER", () => {
  it("is the documented lowercase header name", () => {
    expect(CACHE_STATUS_HEADER).toBe("x-ok-cache");
  });
});

describe("parseCacheStatus", () => {
  it("round-trips a formatted value", () => {
    const value = formatCacheStatus({
      lane: "B",
      status: "STALE",
      surrogateKeys: ["chrome:en"],
      bypassReason: "no-store",
    });

    expect(parseCacheStatus(value)).toEqual({
      lane: "B",
      status: "STALE",
      surrogateKeys: ["chrome:en"],
      bypassReason: "no-store",
    });
  });

  it("returns null when the header is absent", () => {
    expect(parseCacheStatus(null)).toBeNull();
  });

  it("returns null when the lane is not a known lane", () => {
    expect(parseCacheStatus("Z; HIT")).toBeNull();
  });
});
