// @vitest-environment node
import { describe, expect, it } from "vitest";

import { edgeCacheControl, LANE_EDGE_TTL } from "@/src/modules/platform/domain/edge-ttl";

describe("edgeCacheControl", () => {
  it("emits public s-maxage plus stale-while-revalidate for a cacheable lane", () => {
    expect(edgeCacheControl("A")).toBe("public, s-maxage=3600, stale-while-revalidate=86400");
    expect(edgeCacheControl("C")).toBe("public, s-maxage=60, stale-while-revalidate=300");
  });

  it("gives Lane D no Cache-Control, so the Worker proxies it to origin", () => {
    expect(edgeCacheControl("D")).toBeUndefined();
    expect(LANE_EDGE_TTL.D).toBeNull();
  });

  it("gives the media lane a long immutable window", () => {
    expect(edgeCacheControl("media")).toBe("public, s-maxage=31536000, stale-while-revalidate=0");
  });
});
