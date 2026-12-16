// @vitest-environment node
import { describe, expect, it } from "vitest";

import { CACHE_LANES } from "@/src/modules/platform/domain/cache-status";
import {
  DEFAULT_LANE,
  LANE_MANIFEST,
  NON_LOCALIZED_PREFIXES,
  isNonLocalizedPath,
  laneForPath,
} from "@/src/modules/platform/domain/lane-manifest";

describe("lane manifest", () => {
  it("only declares lanes the cache vocabulary knows", () => {
    for (const entry of LANE_MANIFEST) {
      expect(CACHE_LANES).toContain(entry.lane);
    }
    expect(CACHE_LANES).toContain(DEFAULT_LANE);
  });

  it("declares each pattern once and keeps patterns locale-free", () => {
    const patterns = LANE_MANIFEST.map((entry) => entry.pattern);
    expect(new Set(patterns).size).toBe(patterns.length);
    for (const pattern of patterns) {
      expect(pattern.startsWith("/en")).toBe(false);
      expect(pattern.startsWith("/bn")).toBe(false);
    }
  });

  it("resolves exact patterns alone and subtree patterns inclusively", () => {
    expect(laneForPath("/archive")).toBe("C");
    expect(laneForPath("/archive/xyz")).toBe("D");
    expect(laneForPath("/scholars")).toBe("A");
    expect(laneForPath("/scholars/extra")).toBe("D");
    expect(laneForPath("/content")).toBe("B");
    expect(laneForPath("/content/abc")).toBe("B");
  });

  it("fails safe to the default lane for an unlisted path", () => {
    expect(laneForPath("/something-new")).toBe(DEFAULT_LANE);
    expect(DEFAULT_LANE).toBe("D");
  });

  it("knows the non-localized prefixes and nothing else", () => {
    expect(NON_LOCALIZED_PREFIXES).toContain("/api");
    for (const pathname of [
      "/api/health",
      "/admin",
      "/admin-console/x",
      "/auth/signin",
      "/owner",
      "/owner/staff/1",
      "/scholar-os/a",
      "/studio/new",
      "/_next/static/x",
      "/media/first-episode.mp4",
      "/captions/first-episode.en.vtt",
      "/audio/okkhor-sonic-logo.m4a",
      "/sitemap.xml",
      "/manifest.webmanifest",
      "/well-known/jwks.json",
      "/.well-known/jwks.json",
    ]) {
      expect(isNonLocalizedPath(pathname)).toBe(true);
    }
    for (const pathname of ["/archive", "/en/archive", "/topic"]) {
      expect(isNonLocalizedPath(pathname)).toBe(false);
    }
  });
});
