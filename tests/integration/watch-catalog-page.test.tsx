import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { WATCH_PROGRESS_KEY } from "@/src/modules/experience/ui/consumer/watch-state";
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
  {
    id: "item-2",
    title: "The battery chemistry behind fast charging",
    abstract: "Lithium plating limits fast-charge cycles in commercial cells.",
    summaryBn: "দ্রুত চার্জিং সীমিত করে লিথিয়াম প্লেটিং।",
    tags: ["energy", "materials"],
    sourceLanguage: "en",
    authorName: "Okkhor Editorial Fellow",
    publishedAt: "2026-02-04T00:00:00.000Z",
  },
];

const LABELS = {
  eyebrow: "Discovery Engine",
  title: "Watch",
  lead: "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page. Free to watch without signing in.",
};

function renderCatalog() {
  return render(
    <ScholarOsChromeProvider showToast={vi.fn()}>
      <WatchScreen
        items={ITEMS}
        labels={LABELS}
        initialSavedIds={[]}
        isAuthenticated={false}
      />
    </ScholarOsChromeProvider>,
  );
}

describe("watch catalog", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("heads the page Watch and shows no episode wording in its chrome", () => {
    renderCatalog();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Watch");
    expect(screen.queryByText(/EPISODE/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Paper-backed episodes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Latest Episodes/i)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /New Releases/i })).toBeInTheDocument();
  });

  it("shows a first-time visitor no personal rows", () => {
    renderCatalog();

    expect(screen.queryByText("Continue Watching")).not.toBeInTheDocument();
    expect(screen.queryByText("Up Next")).not.toBeInTheDocument();
    expect(screen.queryByText("My List")).not.toBeInTheDocument();
  });

  it("shows a returning visitor a real Continue Watching row", async () => {
    window.localStorage.setItem(
      WATCH_PROGRESS_KEY,
      JSON.stringify({
        "item-1": { positionSeconds: 120, durationSeconds: 600, updatedAt: "2026-03-13T00:00:00Z" },
        "item-2": { positionSeconds: 590, durationSeconds: 600, updatedAt: "2026-03-14T00:00:00Z" },
      }),
    );

    renderCatalog();

    expect(await screen.findByRole("heading", { name: "Continue Watching" })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing published yet/i)).not.toBeInTheDocument();
  });

  it("renders the empty state without the word episode", () => {
    render(
      <ScholarOsChromeProvider showToast={vi.fn()}>
        <WatchScreen items={[]} labels={LABELS} initialSavedIds={[]} isAuthenticated={false} />
      </ScholarOsChromeProvider>,
    );

    expect(screen.getByText(/Nothing published yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/episode/i)).not.toBeInTheDocument();
  });

  it("shows guests a full-archive signup funnel with email Get Started form and Sign in link", () => {
    renderCatalog();

    expect(screen.getByText(/Unlock the full Okkhor research archive/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email address")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Get Started/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth?next=%2Fen%2Farchive",
    );
  });
});
