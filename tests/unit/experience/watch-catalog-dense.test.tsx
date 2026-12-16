import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const ITEMS = [
  {
    id: "item-1",
    title: "Abrupt weakening of deep Atlantic circulation",
    abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
    summaryBn: "উত্তর আটলান্টিকের কোরগুলো AMOC-এর দুর্বলতা দেখায়।",
    tags: ["oceanography", "climate"],
    sourceLanguage: "en",
    authorName: "Okkhor Editorial Fellow",
    publishedAt: "2026-03-12T00:00:00.000Z",
  },
];

const LABELS = {
  eyebrow: "Discovery Engine",
  title: "Watch",
  lead: "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page.",
};

describe("watch catalog dense head", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders the shared dense hero band instead of an ad-hoc header", () => {
    const { container } = render(
      <ScholarOsChromeProvider showToast={vi.fn()}>
        <WatchScreen items={ITEMS} labels={LABELS} initialSavedIds={[]} isAuthenticated={false} />
      </ScholarOsChromeProvider>,
    );

    expect(screen.getByText("Discovery Engine")).toBeInTheDocument();

    const headlines = screen.getAllByRole("heading", { level: 1 });
    expect(headlines).toHaveLength(1);
    expect(headlines[0]).toHaveTextContent("Watch");

    const hero = headlines[0].closest("section");
    expect(hero?.className).toContain("border-b");
    expect(container.querySelector("section.border-b")).not.toBeNull();
  });
});
