import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildWatchTitleLabels } from "@/src/modules/experience/localize";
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

const RELATED = [
  {
    id: "item-2",
    title: "The Southern Ocean carbon gate",
    abstract: "A companion study of the polar carbon sink.",
    summaryBn: "সারসংক্ষেপ।",
    tags: ["oceanography"],
    sourceLanguage: "en",
    authorId: "u-2",
    authorName: "Nafis Rahman",
    publishedAt: "2026-01-04T00:00:00.000Z",
  },
];

describe("title detail immersive head", () => {
  it("paints the black canvas, one h1, and a related rail of poster cards", () => {
    const { container } = render(
      <ScholarOsChromeProvider showToast={() => {}}>
        <WatchTitleScreen
          title={TITLE}
          paper={PAPER}
          related={RELATED}
          initialSaved={false}
          isAuthenticated
          playback={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
          labels={buildWatchTitleLabels("en")}
        />
      </ScholarOsChromeProvider>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(root.getAttribute("style") ?? "").toContain("#3b82f6");
    expect(root.firstElementChild?.querySelectorAll("img")).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "More like this" })).toBeTruthy();
    expect(container.querySelector('a[href="/archive/item-2"]')).not.toBeNull();
  });
});
