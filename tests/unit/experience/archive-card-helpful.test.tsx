import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  ArchiveShowcaseCard,
  type ArchiveEpisode,
} from "@/src/modules/experience/ui/consumer/archive-rail";

const SAMPLE_EPISODE: ArchiveEpisode = {
  id: "ep-ocean-1",
  title: "Atlantic Overturning Dynamics",
  subtitle: "Deep water mass transport",
  summary: "Measurements of deep Atlantic circulation.",
  discipline: "oceanography",
  authors: "Dr. Rahman",
  scholarId: "scholar-1",
  date: "2026-04-01",
  publishedAtIso: "2026-04-01T00:00:00.000Z",
  duration: "12m",
  audioDurationSeconds: 720,
  isFree: true,
  image: "/images/archive-hero.webp",
  keyTakeaways: [],
  sections: [],
};

describe("ArchiveShowcaseCard discipline casing & helpful reaction", () => {
  it("normalizes lowercase discipline names to Title Case above the title", () => {
    render(
      <ArchiveShowcaseCard
        episode={SAMPLE_EPISODE}
        isSaved={false}
        isOfflineCached={false}
        onPlayClick={vi.fn()}
        onPreviewClick={vi.fn()}
        onToggleSave={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Oceanography").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("oceanography")).toBeNull();
  });

  it("renders the helpful toggle button with aria-pressed and calls onToggleHelpful without opening preview", () => {
    const onPreviewClick = vi.fn();
    const onToggleHelpful = vi.fn();

    render(
      <ArchiveShowcaseCard
        episode={SAMPLE_EPISODE}
        isSaved={false}
        isHelpful
        isOfflineCached={false}
        onPlayClick={vi.fn()}
        onPreviewClick={onPreviewClick}
        onToggleSave={vi.fn()}
        onToggleHelpful={onToggleHelpful}
      />,
    );

    const btn = screen.getByRole("button", {
      name: "Remove helpful reaction from Atlantic Overturning Dynamics",
    });
    expect(btn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(btn);
    expect(onToggleHelpful).toHaveBeenCalledTimes(1);
    expect(onPreviewClick).not.toHaveBeenCalled();
  });
});
