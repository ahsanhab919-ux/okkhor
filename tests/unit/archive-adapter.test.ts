import { describe, expect, it } from "vitest";

import type { ArchiveCardItem, ArchiveItemFacet } from "@/src/modules/experience/ui/consumer/catalog-types";
import { toArchiveEpisodes } from "@/src/modules/experience/ui/consumer/watch-screen";

function buildItem(overrides: Partial<ArchiveCardItem> & { id: string }): ArchiveCardItem {
  return {
    title: "Sediment cores reveal rapid climate shifts",
    abstract: "A detailed abstract long enough to yield a real key takeaway sentence for the reader.",
    summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
    tags: ["Climate"],
    sourceLanguage: "en",
    authorName: "Dr. A. Rahman",
    publishedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

function facetMap(entries: [string, ArchiveItemFacet][]): ReadonlyMap<string, ArchiveItemFacet> {
  return new Map(entries);
}

describe("toArchiveEpisodes", () => {
  it("takes discipline, runtime and access level from the item's real published episode", () => {
    const [episode] = toArchiveEpisodes(
      [buildItem({ id: "a" })],
      facetMap([["a", { discipline: "Marine Science", accessLevel: "members_only", durationSeconds: 1800 }]]),
    );

    expect(episode.discipline).toBe("Marine Science");
    expect(episode.duration).toBe("30m");
    expect(episode.isFree).toBe(false);
    expect(episode.audioDurationSeconds).toBe(1800);
  });

  it("marks an item free only when its episode access level is free", () => {
    const [episode] = toArchiveEpisodes(
      [buildItem({ id: "a" })],
      facetMap([["a", { discipline: "Physics", accessLevel: "free" }]]),
    );

    expect(episode.isFree).toBe(true);
    // No published runtime is known, so the duration stays unknown rather than invented.
    expect(episode.duration).toBeUndefined();
    expect(episode.audioDurationSeconds).toBe(0);
  });

  it("falls back to the item's own first real tag when no episode names a discipline", () => {
    const [episode] = toArchiveEpisodes(
      [buildItem({ id: "a", tags: ["Oceanography", "Climate"] })],
      facetMap([]),
    );

    expect(episode.discipline).toBe("Oceanography");
    expect(episode.duration).toBeUndefined();
    expect(episode.isFree).toBe(false);
  });

  it("degrades to a neutral discipline rather than inventing one", () => {
    const [episode] = toArchiveEpisodes([buildItem({ id: "a", tags: [] })], facetMap([]));

    expect(episode.discipline).toBe("General");
  });

  it("derives the summary from abstract, then Bangla summary, then title", () => {
    const [fromAbstract] = toArchiveEpisodes(
      [buildItem({ id: "a", abstract: "  The real abstract.  " })],
      facetMap([]),
    );
    expect(fromAbstract.summary).toBe("The real abstract.");

    const [fromBangla] = toArchiveEpisodes(
      [buildItem({ id: "b", abstract: "   ", summaryBn: "বাংলা" })],
      facetMap([]),
    );
    expect(fromBangla.summary).toBe("বাংলা");

    const [fromTitle] = toArchiveEpisodes(
      [buildItem({ id: "c", abstract: "", summaryBn: "  ", title: "Only a title" })],
      facetMap([]),
    );
    expect(fromTitle.summary).toBe("Only a title");
    // A summary with no long sentence still yields a real fallback takeaway.
    expect(fromTitle.keyTakeaways).toHaveLength(1);
  });

  it("carries the real Bangla note and source link into the editable section", () => {
    const [episode] = toArchiveEpisodes(
      [buildItem({ id: "a", summaryBn: "নোট", sourceUrl: "https://example.org/paper" })],
      facetMap([]),
    );

    expect(episode.sections[0].banglaNote).toBe("নোট");
    expect(episode.sections[0].citation).toBe("https://example.org/paper");
  });
});
