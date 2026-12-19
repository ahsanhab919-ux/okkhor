import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  LibraryScreen,
  type LibraryScreenLabels,
} from "@/src/modules/experience/ui/consumer/library/library-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: LibraryScreenLabels = {
  eyebrow: "YOUR READING LIST",
  title: "My Library",
  lead: "Everything you saved, newest first.",
  count: "1 saved item",
  emptyLead: "Nothing saved yet. Browse the",
  emptyLink: "research archive",
  emptyTrail: "and tap Save on anything you want to read again.",
  badge: "Saved",
  savedOn: "Saved {date}",
  readSummary: "Read the summary",
  remove: "Remove",
  removing: "Removing...",
  removeError: "The request could not be completed.",
  tabsAria: "Library sections",
  tabSaved: "Saved",
  tabWatching: "Continue Watching",
  watchingEmptyLead: "Nothing in progress yet. Open a title in the",
  watchingEmptyLink: "research archive",
  watchingEmptyTrail: "and anything you leave unfinished appears here.",
  resume: "Resume",
};

const ENTRIES = [
  {
    item: {
      id: "a",
      title: "Sediment cores reveal rapid shifts",
      summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
      sourceLanguage: "en",
      tags: ["climate"],
    },
    savedAt: "2026-02-10T00:00:00.000Z",
  },
];

describe("library theme-aware head", () => {
  it("uses the theme-aware surface without an auth mosaic backdrop, renders one h1, and keeps the saved-item link", () => {
    const { container } = render(<LibraryScreen entries={ENTRIES} resumeItems={[]} labels={LABELS} />);

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("to-surface");
    expect(root.className).toContain("text-on-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className).not.toContain("dark");
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("My Library");
    expect(container.querySelector('a[href="/content/a"]')).not.toBeNull();
  });
});
