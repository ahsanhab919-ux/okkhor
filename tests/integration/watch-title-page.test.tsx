import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WatchTitleScreen } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const TITLE = {
  id: "item-1",
  title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
  discipline: "oceanography",
  durationSeconds: 420,
  publishedAt: "2026-03-12T00:00:00.000Z",
  accessLevel: "free" as const,
  posterSrc: "/images/archive-hero.webp",
  captions: [
    { language: "bn" as const, label: "বাংলা", src: "/captions/ep-1.bn.vtt" },
    { language: "en" as const, label: "English", src: "/captions/ep-1.en.vtt" },
  ],
  notesEn: "The reshuffled deep circulation helps explain the delayed CO2 drop.",
  notesBn: "গভীর স্রোতের পুনর্বিন্যাস কার্বন ডাই-অক্সাইড পতনের সময়সীমা ব্যাখ্যা করে।",
  abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
  summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
  authorName: "Okkhor Editorial Fellow",
  tags: ["oceanography", "climate"],
};

const PAPER = {
  title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
  abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
  summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
  sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
};

function renderTitle(overrides: Partial<Parameters<typeof WatchTitleScreen>[0]> = {}) {
  return render(
    <ScholarOsChromeProvider showToast={vi.fn()}>
      <WatchTitleScreen
        title={TITLE}
        paper={PAPER}
        related={[]}
        initialSaved={false}
        isAuthenticated
        playback={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
        {...overrides}
      />
    </ScholarOsChromeProvider>,
  );
}

describe("watch title page", () => {
  it("mounts the player, its captions and all three tabs", () => {
    const { container } = renderTitle();

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/ep-1.mp4",
    );
    expect(container.querySelectorAll("track")).toHaveLength(2);

    for (const tab of ["Overview", "Notes", "Paper"]) {
      expect(screen.getByRole("tab", { name: tab })).toBeInTheDocument();
    }
  });

  it("offers no reading-only mode control", () => {
    renderTitle();

    expect(
      screen.queryByRole("button", { name: /Side-by-Side|বাংলা Summary|English Abstract/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Text size/i })).not.toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in instead of mounting a members-only video", () => {
    const { container } = renderTitle({
      isAuthenticated: false,
      title: { ...TITLE, accessLevel: "members_only" },
    });

    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText(/This video is for members/i)).toBeInTheDocument();
  });

  it("shows the poster state when no provider resolves to a playable source", () => {
    const { container } = renderTitle({ playback: { kind: "unavailable" } });

    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
  });

  it("carries the reader's exports into the Paper tab", () => {
    renderTitle();

    fireEvent.click(screen.getByRole("tab", { name: "Paper" }));

    expect(screen.getByRole("button", { name: /BibTeX/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export HTML/i })).toBeInTheDocument();
  });
});
