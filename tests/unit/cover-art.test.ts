import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";

/*
 * S5 — the cover pipeline. Every asset under `public/images/` is WebP, so no resolver may hand back
 * a `.jpg`. See docs/plans/2026-12-02-video-experience-improvements.md (§S5).
 */
describe("research cover resolution", () => {
  it("maps a topic to its WebP cover", () => {
    expect(
      resolveResearchCover({ id: "a", title: "The Atlantic overturning", tags: [] }),
    ).toBe("/images/archive-ocean.webp");
    expect(
      resolveResearchCover({ id: "b", title: "Neural scaling laws", tags: [] }),
    ).toBe("/images/archive-neural.webp");
  });

  it("only ever resolves a WebP asset, including the hash fallback", () => {
    const inputs = Array.from({ length: 40 }, (_, index) => ({
      id: `ep-${index}`,
      title: `Untitled study ${index}`,
      tags: [] as string[],
    }));

    for (const input of inputs) {
      expect(resolveResearchCover(input)).toMatch(/^\/images\/[a-z-]+\.webp$/);
    }
  });

  it("is deterministic for a given id", () => {
    const input = { id: "ep-42", title: "Untitled", tags: [] };

    expect(resolveResearchCover(input)).toBe(resolveResearchCover(input));
  });
});

/*
 * §4.5 — cover art is served from the Cloudflare-fronted R2 origin in production. The resolver stays
 * same-origin when no base is configured, so local dev and every existing call site are unchanged.
 */
describe("research cover CDN base", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefixes the configured CDN origin", () => {
    expect(
      resolveResearchCover(
        { id: "a", title: "The Atlantic overturning", tags: [] },
        "https://media.okkhor.org",
      ),
    ).toBe("https://media.okkhor.org/images/archive-ocean.webp");
  });

  it("normalizes a trailing slash on the origin", () => {
    expect(
      resolveResearchCover({ id: "b", title: "Neural scaling laws", tags: [] }, "https://media.okkhor.org/"),
    ).toBe("https://media.okkhor.org/images/archive-neural.webp");
  });

  it("stays same-origin when no CDN base is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_CDN_BASE_URL", "");

    expect(resolveResearchCover({ id: "c", title: "Untitled", tags: [] })).toMatch(/^\/images\//);
  });

  it("reads the CDN base from `NEXT_PUBLIC_CDN_BASE_URL` by default", () => {
    vi.stubEnv("NEXT_PUBLIC_CDN_BASE_URL", "https://media.okkhor.org");

    expect(resolveResearchCover({ id: "d", title: "The Atlantic overturning", tags: [] })).toBe(
      "https://media.okkhor.org/images/archive-ocean.webp",
    );
  });
});
