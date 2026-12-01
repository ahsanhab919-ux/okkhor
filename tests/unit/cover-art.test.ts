import { describe, expect, it } from "vitest";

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
