import {
  getRecommendationsForItem,
  parseRecommendationQuery,
} from "@/src/modules/content/application/content-service";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";

function item(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: `Title ${overrides.id}`,
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    publishedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("recommendation rail", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("ranks items that share more tags first and excludes the source item", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics", "ethics"] }));
    await repository.createItem(item({ id: "one-match", tags: ["genomics"] }));
    await repository.createItem(item({ id: "two-match", tags: ["ethics", "genomics"] }));

    const rail = await getRecommendationsForItem("source");

    expect(rail.map((entry) => entry.id)).toEqual(["two-match", "one-match"]);
  });

  it("returns an empty rail for an unknown or unpublished source id", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "draft", status: "draft", tags: ["genomics"] }));

    expect(await getRecommendationsForItem("missing")).toEqual([]);
    expect(await getRecommendationsForItem("draft")).toEqual([]);
  });

  it("falls back to the same author's other published items when no tag matches", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", authorId: "author-1", tags: ["genomics"] }));
    await repository.createItem(item({ id: "by-author", authorId: "author-1", tags: ["ecology"] }));
    await repository.createItem(item({ id: "by-other", authorId: "author-2", tags: ["ecology"] }));

    const rail = await getRecommendationsForItem("source");

    expect(rail.map((entry) => entry.id)).toEqual(["by-author"]);
  });

  it("caps the rail at the requested limit", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics"] }));
    await repository.createItem(item({ id: "a", tags: ["genomics"], publishedAt: "2026-02-01T00:00:00.000Z" }));
    await repository.createItem(item({ id: "b", tags: ["genomics"], publishedAt: "2026-03-01T00:00:00.000Z" }));

    const rail = await getRecommendationsForItem("source", { limit: 1 });

    expect(rail.map((entry) => entry.id)).toEqual(["b"]);
  });
});

describe("recommendation query parsing", () => {
  it("requires a non-blank item id", () => {
    expect(() => parseRecommendationQuery({ itemId: "" })).toThrow(
      expect.objectContaining({ code: "CONTENT_VALIDATION_FAILED", status: 400 }),
    );
    expect(() => parseRecommendationQuery({})).toThrow();
  });

  it("coerces a string limit and leaves an absent limit undefined", () => {
    expect(parseRecommendationQuery({ itemId: "paper-1", limit: "12" }).limit).toBe(12);
    expect(parseRecommendationQuery({ itemId: "paper-1" }).limit).toBeUndefined();
  });

  it("rejects a non-positive or oversized limit", () => {
    expect(() => parseRecommendationQuery({ itemId: "paper-1", limit: "0" })).toThrow();
    expect(() => parseRecommendationQuery({ itemId: "paper-1", limit: "-1" })).toThrow();
    expect(() => parseRecommendationQuery({ itemId: "paper-1", limit: "21" })).toThrow();
  });
});
