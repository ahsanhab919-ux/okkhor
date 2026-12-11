// @vitest-environment node
// node, not jsdom: importing `next.config.ts` evaluates the config, which builds the incremental
// cache-handler bundle with esbuild — and esbuild's realm invariant (`TextEncoder` output is a
// `Uint8Array`) does not hold under jsdom's globals.
import { describe, expect, it } from "vitest";

import nextConfig from "@/next.config";

/*
 * S5 — the image pipeline configuration. The optimizer must negotiate AVIF then WebP, and the
 * derived `srcset` widths must cover the cover slots the catalog renders into (the 245 px cover
 * needs 490 for 2×-DPR). See docs/archive/plans/2026-12-02-video-experience-improvements.md (§S5).
 */
describe("next/image pipeline", () => {
  it("negotiates AVIF then WebP", () => {
    expect(nextConfig.images?.formats).toEqual(["image/avif", "image/webp"]);
  });

  it("derives srcset widths from the cover slots", () => {
    expect(nextConfig.images?.deviceSizes).toContain(490);
    expect(nextConfig.images?.deviceSizes).toContain(1376);
  });
});
