// @vitest-environment node
import { describe, expect, it } from "vitest";

import { classifyLane } from "@/src/modules/platform/domain/route-lane";

describe("classifyLane", () => {
  it.each([
    ["/", "B"],
    ["/content/abc", "B"],
    ["/topics", "B"],
    ["/u/scholar-1", "B"],
    ["/scholars", "A"],
    ["/tags/lothal", "A"],
    ["/categories/archaeology", "A"],
    ["/archive", "C"],
    ["/learning", "C"],
    ["/archive/xyz", "D"],
    ["/search", "D"],
    ["/community", "D"],
    ["/account/preferences", "D"],
    ["/api/metrics", "D"],
    ["/something-new", "D"],
  ])("classifies %s as lane %s", (pathname, lane) => {
    expect(classifyLane(pathname)).toBe(lane);
  });
});
