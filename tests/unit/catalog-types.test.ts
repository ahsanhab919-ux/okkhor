import { describe, expect, it } from "vitest";

import type {
  ArchiveCardItem,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";

describe("catalog types", () => {
  it("describes a published monograph card with server-resolved fields", () => {
    const item: ArchiveCardItem = {
      id: "item-1",
      title: "Abrupt weakening of deep Atlantic circulation",
      abstract: "Pa/Th records from three cores show an abrupt AMOC slowdown.",
      summaryBn: "উত্তর আটলান্টিকের কোরগুলো AMOC-এর দুর্বলতা দেখায়।",
      tags: ["oceanography", "climate"],
      sourceLanguage: "en",
      authorName: "Okkhor Editorial Fellow",
      publishedAt: "2026-03-12T00:00:00.000Z",
      sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
    };

    expect(item.tags).toHaveLength(2);
    expect(item.authorName).toBe("Okkhor Editorial Fellow");
  });

  it("describes a discipline facet with its published count", () => {
    const facet: DisciplineFacet = { name: "oceanography", count: 3 };

    expect(facet.name).toBe("oceanography");
    expect(facet.count).toBe(3);
  });
});
