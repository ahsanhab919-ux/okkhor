import { NextRequest } from "next/server";

import { GET as recommendationsRoute } from "@/app/api/recommendations/route";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";

const RECOMMENDATIONS_URL = "http://localhost/api/recommendations";

type ErrorPayload = {
  error: { code: string };
};

function get(query: string) {
  return new NextRequest(`${RECOMMENDATIONS_URL}${query}`, { method: "GET" });
}

function item(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: `Title ${overrides.id}`,
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    authorId: "author-1",
    publishedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("recommendations route", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("returns a projection of the ranked rail for a published id, cached publicly", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics"] }));
    await repository.createItem(item({ id: "similar", tags: ["genomics"] }));

    const response = await recommendationsRoute(get("?itemId=source"));
    const payload = (await response.json()) as { items: { id: string; title: string }[] };

    expect(response.status).toBe(200);
    expect(payload.items.map((entry) => entry.id)).toEqual(["similar"]);
    expect(Object.keys(payload.items[0]).sort()).toEqual([
      "abstract",
      "authorId",
      "id",
      "publishedAt",
      "tags",
      "title",
    ]);
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=600",
    );
  });

  it("returns an empty, cached rail for an unknown or unpublished id", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "draft", status: "draft", tags: ["genomics"] }));

    const missing = await recommendationsRoute(get("?itemId=missing"));
    expect(missing.status).toBe(200);
    expect(((await missing.json()) as { items: unknown[] }).items).toEqual([]);

    const draft = await recommendationsRoute(get("?itemId=draft"));
    expect(draft.status).toBe(200);
    expect(((await draft.json()) as { items: unknown[] }).items).toEqual([]);
  });

  it("rejects a missing or malformed query with 400", async () => {
    const missing = await recommendationsRoute(get(""));
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as ErrorPayload).error.code).toBe("CONTENT_VALIDATION_FAILED");

    const overLimit = await recommendationsRoute(get("?itemId=source&limit=21"));
    expect(overLimit.status).toBe(400);
    expect(((await overLimit.json()) as ErrorPayload).error.code).toBe("CONTENT_VALIDATION_FAILED");
  });

  it("honours an explicit limit", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics"] }));
    await repository.createItem(
      item({ id: "a", tags: ["genomics"], publishedAt: "2026-02-01T00:00:00.000Z" }),
    );
    await repository.createItem(
      item({ id: "b", tags: ["genomics"], publishedAt: "2026-03-01T00:00:00.000Z" }),
    );

    const response = await recommendationsRoute(get("?itemId=source&limit=1"));
    const payload = (await response.json()) as { items: { id: string }[] };

    expect(payload.items.map((entry) => entry.id)).toEqual(["b"]);
  });
});
