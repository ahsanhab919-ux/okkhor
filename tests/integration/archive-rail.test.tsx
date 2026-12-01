import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  ArchiveShowcaseCard,
  type ArchiveEpisode,
} from "@/src/modules/experience/ui/consumer/archive-rail";

const EPISODE: ArchiveEpisode = {
  id: "ep-1",
  title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
  discipline: "Oceanography",
  category: "Science",
  duration: "7m 00s",
  difficulty: "Beginner",
  authors: "Dr. Samira Karim",
  scholarId: "scholar-1",
  date: "2026-03-12",
  publishedAtIso: "2026-03-12T00:00:00.000Z",
  image: "/images/archive-hero.webp",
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
      isQueued={false}
      isOfflineCached={false}
      onCardClick={noop}
      onPlayClick={noop}
      onPreviewClick={noop}
      onToggleSave={noop}
      onToggleQueue={noop}
      onToggleOffline={noop}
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
});
