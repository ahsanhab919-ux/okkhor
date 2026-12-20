import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_EDITORIAL_COLLECTIONS,
  DEFAULT_ORGANIZATIONS,
  DEFAULT_WATCH_SECTIONS,
  type WatchDiscoveryCatalog,
} from "@/src/modules/discovery/domain/discovery-types";
import type { ArchiveEpisode } from "@/src/modules/experience/ui/consumer/archive-rail";
import { WatchDiscoveryRails } from "@/src/modules/experience/ui/consumer/watch-discovery-rails";

const SAMPLE_EPISODE: ArchiveEpisode = {
  id: "item-transformer",
  title: "Attention Is All You Need",
  discipline: "LLMs",
  duration: "18m",
  authors: "Okkhor Editorial Fellow",
  scholarId: "scholar-1",
  date: "NOV 22, 2026",
  publishedAtIso: "2026-11-22T00:00:00Z",
  image: "/images/archive-neural.webp",
  isFree: true,
  summary: "How self-attention replaced recurrence in modern language models.",
  keyTakeaways: [],
  sections: [],
  audioDurationSeconds: 1080,
};

function makeCatalog(overrides: Partial<WatchDiscoveryCatalog> = {}): WatchDiscoveryCatalog {
  return {
    sections: [...DEFAULT_WATCH_SECTIONS],
    collections: [...DEFAULT_EDITORIAL_COLLECTIONS],
    organizations: [...DEFAULT_ORGANIZATIONS],
    series: [],
    scholarPersonas: [],
    assignments: [],
    ...overrides,
  };
}

describe("WatchDiscoveryRails (Wave 2)", () => {
  it("auto-hides all empty editorial sections when no episodes are assigned", () => {
    const { container } = render(
      <WatchDiscoveryRails
        locale="en"
        catalog={makeCatalog()}
        episodes={[SAMPLE_EPISODE]}
        watchProgress={{}}
        savedIds={new Set()}
        offlineIds={[]}
        helpfulIds={new Set()}
        realTrendingSet={new Set()}
        getPreviewSrc={() => undefined}
        onPlay={vi.fn()}
        onPreview={vi.fn()}
        onToggleSave={vi.fn()}
        onToggleHelpful={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
  });

  it("displays a single episode across multiple discovery zones with zero duplication", () => {
    const catalog = makeCatalog({
      assignments: [
        {
          episodeId: "ep-uuid-1",
          researchItemId: "item-transformer",
          isOriginal: true,
          isExclusive: false,
          collectionSlugs: ["forgotten-gems"],
          organizationSlugs: ["google"],
          extraDisciplines: ["ai"],
        },
      ],
      scholarPersonas: [
        {
          id: "persona-1",
          slug: "aria-ai",
          name: "Dr. Aria",
          roleTitle: "Technology Scholar",
          identityType: "ai_virtual",
          bioEn: "Virtual AI research guide.",
          bioBn: "ভার্চুয়াল এআই গবেষক।",
          isSpotlight: true,
          displayOrder: 10,
        },
      ],
    });

    render(
      <WatchDiscoveryRails
        locale="en"
        catalog={catalog}
        episodes={[SAMPLE_EPISODE]}
        watchProgress={{}}
        savedIds={new Set()}
        offlineIds={[]}
        helpfulIds={new Set()}
        realTrendingSet={new Set()}
        getPreviewSrc={() => undefined}
        onPlay={vi.fn()}
        onPreview={vi.fn()}
        onToggleSave={vi.fn()}
        onToggleHelpful={vi.fn()}
      />,
    );

    expect(screen.getByText("Okkhor Originals")).toBeTruthy();
    expect(screen.getByText("Inside Big Tech")).toBeTruthy();
    expect(screen.getByText("Forgotten Gems")).toBeTruthy();
    expect(screen.getByText("Scholar Spotlight")).toBeTruthy();
    expect(screen.getByText("AI Scholar")).toBeTruthy();
    // Empty zones remain auto-hidden
    expect(screen.queryByText("Okkhor Exclusives")).toBeNull();
    expect(screen.queryByText("University Research")).toBeNull();
  });
});
