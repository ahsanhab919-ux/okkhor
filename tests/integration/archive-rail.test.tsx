import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  ArchiveShowcaseCard,
  type ArchiveEpisode,
} from "@/src/modules/experience/ui/consumer/archive-rail";

const EPISODE: ArchiveEpisode = {
  id: "ep-1",
  title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
  discipline: "Oceanography",
  duration: "7m",
  authors: "Dr. Samira Karim",
  scholarId: "scholar-1",
  date: "2026-03-12",
  publishedAtIso: "2026-03-12T00:00:00.000Z",
  image: "/images/archive-hero.webp",
  isFree: true,
  summary: "Pa/Th records from three cores show an abrupt AMOC slowdown.",
  keyTakeaways: [],
  sections: [],
  audioDurationSeconds: 420,
};

function noop() {}

function renderCard() {
  return render(
    <ArchiveShowcaseCard
      episode={EPISODE}
      isSaved={false}
      isOfflineCached={false}
      onPlayClick={noop}
      onPreviewClick={noop}
      onToggleSave={noop}
    />,
  );
}

describe("archive showcase card", () => {
  it("falls back to the discipline badge when no badge text is supplied", () => {
    renderCard();

    expect(screen.queryByText(/EPISODE/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("Oceanography").length).toBeGreaterThan(0);
  });

  it("exposes no tooltip containing the word episode", () => {
    renderCard();

    expect(screen.queryByTitle(/episode/i)).not.toBeInTheDocument();
  });

  it("names the play affordance as watch or resume", () => {
    renderCard();

    expect(
      screen.getByRole("button", { name: /^(Watch|Resume) Why did the deep Atlantic/i }),
    ).toBeInTheDocument();
  });

  it("opens the quick preview from the card body by default", () => {
    const onPlayClick = vi.fn();
    const onPreviewClick = vi.fn();
    render(
      <ArchiveShowcaseCard
        episode={EPISODE}
        isSaved={false}
        isOfflineCached={false}
        onPlayClick={onPlayClick}
        onPreviewClick={onPreviewClick}
        onToggleSave={noop}
      />,
    );

    // The card body's accessible name is the episode title; the play button is named "Watch …".
    screen.getByRole("button", { name: EPISODE.title }).click();

    expect(onPreviewClick).toHaveBeenCalledTimes(1);
    expect(onPlayClick).not.toHaveBeenCalled();
  });

  it("resumes playback from the card body on a Continue Watching card", () => {
    const onPlayClick = vi.fn();
    const onPreviewClick = vi.fn();
    render(
      <ArchiveShowcaseCard
        episode={EPISODE}
        isSaved={false}
        isOfflineCached={false}
        isResumeCard
        onPlayClick={onPlayClick}
        onPreviewClick={onPreviewClick}
        onToggleSave={noop}
      />,
    );

    screen.getByRole("button", { name: EPISODE.title }).click();

    expect(onPlayClick).toHaveBeenCalledTimes(1);
    expect(onPreviewClick).not.toHaveBeenCalled();
  });
});
