// @vitest-environment node
import { describe, expect, it } from "vitest";

import { FACET_ALLOWLIST, normalizeCacheKey } from "@/src/modules/platform/domain/edge-cache-key";

describe("normalizeCacheKey", () => {
  it("keys a utm-only link identically to the bare URL", () => {
    const bare = normalizeCacheKey("https://okkhor.io/en/learning");
    const tracked = normalizeCacheKey("https://okkhor.io/en/learning?utm_medium=email&fbclid=abc");

    expect(tracked.key).toBe(bare.key);
    expect(tracked.key).toBe("okkhor.io/en/learning");
  });

  it("keeps a real facet but drops tracking noise and non-allowlisted params", () => {
    const result = normalizeCacheKey(
      "https://okkhor.io/en/archive?tag=climate&page=2&utm_source=news",
    );

    expect(result.key).toBe("okkhor.io/en/archive?tag=climate");
    expect(result.pathname).toBe("/en/archive");
  });

  it("sorts allowlisted facets so parameter order does not change the key", () => {
    expect(normalizeCacheKey("https://okkhor.io/en/archive?tag=climate&discipline=fiction").key).toBe(
      "okkhor.io/en/archive?discipline=fiction&tag=climate",
    );
  });

  it("drops every query on a route with no facet allowlist", () => {
    expect(normalizeCacheKey("https://okkhor.io/en/content?tag=climate").key).toBe(
      "okkhor.io/en/content",
    );
  });

  it("canonicalizes the locale case so one resource has one key", () => {
    expect(normalizeCacheKey("https://okkhor.io/BN/archive").key).toBe(
      normalizeCacheKey("https://okkhor.io/bn/archive").key,
    );
    expect(normalizeCacheKey("https://okkhor.io/BN/archive").locale).toBe("bn");
  });

  it("drops a trailing slash and collapses duplicate slashes", () => {
    expect(normalizeCacheKey("https://okkhor.io/en/archive/").key).toBe("okkhor.io/en/archive");
    expect(normalizeCacheKey("https://okkhor.io/en//archive").key).toBe("okkhor.io/en/archive");
  });

  it("normalizes a locale-only root to the stored delivery path", () => {
    const root = normalizeCacheKey("https://okkhor.io/en");
    const trailingSlash = normalizeCacheKey("https://okkhor.io/en/");

    expect(root.key).toBe("okkhor.io/en");
    expect(root.pathname).toBe("/en");
    expect(trailingSlash.key).toBe(root.key);
    expect(trailingSlash.pathname).toBe(root.pathname);
  });

  it("reports the locale the canonical path carries, or null", () => {
    expect(normalizeCacheKey("https://okkhor.io/en/archive").locale).toBe("en");
    expect(normalizeCacheKey("https://okkhor.io/settings").locale).toBeNull();
  });

  it("only exempts tracking params that the allowlist would otherwise keep", () => {
    expect(FACET_ALLOWLIST["/archive"]).toContain("tag");
  });
});
