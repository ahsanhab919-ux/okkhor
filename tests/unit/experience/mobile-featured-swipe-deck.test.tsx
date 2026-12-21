import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ArchiveEpisode } from "@/src/modules/experience/ui/consumer/archive-rail";
import { MobileFeaturedSwipeDeck } from "@/src/modules/experience/ui/consumer/mobile-featured-swipe-deck";

function makeEpisode(id: string, title: string, discipline = "Climate"): ArchiveEpisode {
  return {
    id,
    title,
    discipline,
    duration: "14m",
    authors: "Dr. Amina Rahman",
    scholarId: `scholar-${id}`,
    date: "NOV 22, 2026",
    publishedAtIso: "2026-11-22T00:00:00Z",
    image: "/images/test-cover.jpg",
    isFree: true,
    summary: `Summary for ${title}.`,
    keyTakeaways: [],
    sections: [],
    audioDurationSeconds: 840,
  };
}

describe("MobileFeaturedSwipeDeck", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const episodes = [
    makeEpisode("ep-1", "Sundarbans Tidal Telemetry", "Climate"),
    makeEpisode("ep-2", "Pala Copper Plate Epigraphy", "Archaeology"),
  ];

  it("renders Featured Monograph label, counter, and advances on Next + restores on Undo", () => {
    const onWatch = vi.fn();
    const onSave = vi.fn();

    render(
      <MobileFeaturedSwipeDeck
        episodes={episodes}
        savedIds={new Set()}
        trendingIds={new Set(["ep-1"])}
        onWatch={onWatch}
        onSave={onSave}
      />,
    );

    expect(screen.getByText("Featured Monograph")).toBeTruthy();
    expect(screen.getByText("1 / 2")).toBeTruthy();
    expect(screen.getByText("Sundarbans Tidal Telemetry")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Skip to next monograph" }));
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(screen.getByText("2 / 2")).toBeTruthy();
    expect(screen.getByText("Pala Copper Plate Epigraphy")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Undo last swipe" }));
    expect(screen.getByText("1 / 2")).toBeTruthy();
    expect(screen.getByText("Sundarbans Tidal Telemetry")).toBeTruthy();
  });

  it("calls onSave and advances on Save, and calls onWatch on Watch", () => {
    const onWatch = vi.fn();
    const onSave = vi.fn();

    render(
      <MobileFeaturedSwipeDeck
        episodes={episodes}
        savedIds={new Set()}
        onWatch={onWatch}
        onSave={onSave}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Watch/i }));
    expect(onWatch).toHaveBeenCalledWith("ep-1");

    fireEvent.click(screen.getByRole("button", { name: "Save monograph to Library" }));
    expect(onSave).toHaveBeenCalledWith(episodes[0]);

    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(screen.getByText("2 / 2")).toBeTruthy();
  });

  it("shows end-of-deck state after swiping all episodes and resets on Shuffle & Explore Again", () => {
    render(
      <MobileFeaturedSwipeDeck
        episodes={episodes}
        savedIds={new Set()}
        onWatch={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Skip to next monograph" }));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    fireEvent.click(screen.getByRole("button", { name: "Skip to next monograph" }));
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(screen.getByText(/Explored all 2 monographs/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Shuffle & Explore Again/i }));

    expect(screen.getByText("1 / 2")).toBeTruthy();
  });

  it("mounts muted inline preview video after settle delay when preview is available and unmounts on swipe", () => {
    const { container } = render(
      <MobileFeaturedSwipeDeck
        episodes={episodes}
        savedIds={new Set()}
        getPreviewSrc={(id) => (id === "ep-1" ? "https://media-qa.okkhor.io/previews/ep-1.mp4" : undefined)}
        onWatch={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    // Not mounted immediately before settle delay
    expect(container.querySelector("video")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(650);
    });

    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.getAttribute("src")).toBe("https://media-qa.okkhor.io/previews/ep-1.mp4");

    // Swipe to ep-2 (no preview available) — video unmounts cleanly
    fireEvent.click(screen.getByRole("button", { name: "Skip to next monograph" }));
    act(() => {
      vi.advanceTimersByTime(900);
    });

    expect(screen.getByText("2 / 2")).toBeTruthy();
    expect(container.querySelector("video")).toBeNull();
  });
});
