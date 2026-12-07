import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  getEpisodeStore,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";

function buildItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Title",
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function buildEpisode(overrides: Partial<Episode> & { id: string; researchItemId: string }): Episode {
  return {
    title: "Episode",
    narrationLanguage: "en",
    accessLevel: "free",
    status: "published",
    tags: [],
    captionTracks: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("filtered public content list", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("matches a case-insensitive query across title, abstract, and Bangla summary", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(
      buildItem({ id: "title", title: "Monsoon Sediment Stratigraphy", publishedAt: "2026-01-01T00:00:00.000Z" }),
    );
    await repository.createItem(
      buildItem({ id: "abstract", abstract: "A study of monsoon rainfall.", publishedAt: "2026-01-02T00:00:00.000Z" }),
    );
    await repository.createItem(
      buildItem({ id: "summary", summaryBn: "বর্ষাকালীন বিশ্লেষণ।", publishedAt: "2026-01-03T00:00:00.000Z" }),
    );
    await repository.createItem(
      buildItem({ id: "mismatch", title: "Unrelated", abstract: "Nothing here.", publishedAt: "2026-01-04T00:00:00.000Z" }),
    );

    const byTitle = await repository.listPublishedItems({ limit: 10, query: "MONSOON" });
    expect(byTitle.items.map((item) => item.id)).toEqual(["abstract", "title"]);

    const byBn = await repository.listPublishedItems({ limit: 10, query: "বর্ষাকালীন" });
    expect(byBn.items.map((item) => item.id)).toEqual(["summary"]);
  });

  it("filters by the discipline of an item's published episode only", async () => {
    const repository = getMemoryContentRepository();
    const store = getEpisodeStore();
    await repository.createItem(buildItem({ id: "physics", publishedAt: "2026-01-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "biology", publishedAt: "2026-01-02T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "draft-episode", publishedAt: "2026-01-03T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "no-episode", publishedAt: "2026-01-04T00:00:00.000Z" }));

    store.episodes.set("e1", buildEpisode({ id: "e1", researchItemId: "physics", discipline: "Physics" }));
    store.episodes.set("e2", buildEpisode({ id: "e2", researchItemId: "biology", discipline: "Biology" }));
    // A draft episode contributes no discipline.
    store.episodes.set(
      "e3",
      buildEpisode({ id: "e3", researchItemId: "draft-episode", discipline: "Physics", status: "draft" }),
    );

    const physics = await repository.listPublishedItems({ limit: 10, discipline: "Physics" });
    expect(physics.items.map((item) => item.id)).toEqual(["physics"]);
  });

  it("orders oldest-first when asked", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "a", publishedAt: "2026-01-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "c", publishedAt: "2026-03-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "b", publishedAt: "2026-02-01T00:00:00.000Z" }));

    const result = await repository.listPublishedItems({ limit: 10, sort: "oldest" });

    expect(result.items.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("orders title A–Z case-insensitively and disables the keyset cursor", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "a", title: "zebra", publishedAt: "2026-01-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "b", title: "Alpha", publishedAt: "2026-02-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "c", title: "beta", publishedAt: "2026-03-01T00:00:00.000Z" }));

    const firstPage = await repository.listPublishedItems({ limit: 2, sort: "title" });

    expect(firstPage.items.map((item) => item.title)).toEqual(["Alpha", "beta"]);
    // A title ordering cannot be resumed by the publish-instant cursor.
    expect(firstPage.nextCursor).toBeUndefined();
  });

  it("combines query, discipline, and sort", async () => {
    const repository = getMemoryContentRepository();
    const store = getEpisodeStore();
    await repository.createItem(
      buildItem({ id: "old", title: "Alpha monsoon", publishedAt: "2026-01-01T00:00:00.000Z" }),
    );
    await repository.createItem(
      buildItem({ id: "new", title: "Beta monsoon", publishedAt: "2026-03-01T00:00:00.000Z" }),
    );
    await repository.createItem(
      buildItem({ id: "other", title: "Gamma monsoon", publishedAt: "2026-02-01T00:00:00.000Z" }),
    );

    store.episodes.set("e1", buildEpisode({ id: "e1", researchItemId: "old", discipline: "Physics" }));
    store.episodes.set("e2", buildEpisode({ id: "e2", researchItemId: "new", discipline: "Physics" }));
    store.episodes.set("e3", buildEpisode({ id: "e3", researchItemId: "other", discipline: "Biology" }));

    const result = await repository.listPublishedItems({
      limit: 10,
      query: "monsoon",
      discipline: "Physics",
      sort: "oldest",
    });

    expect(result.items.map((item) => item.id)).toEqual(["old", "new"]);
  });
});
