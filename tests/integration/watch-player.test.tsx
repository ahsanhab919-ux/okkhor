import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WatchPlayer } from "@/src/modules/experience/ui/consumer/watch-player";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const playSpy = vi.fn(async () => {});
const pauseSpy = vi.fn(() => {});

function renderPlayer() {
  return render(
    <WatchPlayer
      id="ep-1"
      title="Why did the deep Atlantic circulation weaken 115,000 years ago?"
      posterSrc="/images/archive-hero.webp"
      source={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
      captions={[
        { language: "bn", label: "বাংলা", src: "/captions/ep-1.bn.vtt" },
        { language: "en", label: "English", src: "/captions/ep-1.en.vtt" },
      ]}
    />,
  );
}

describe("watch player island", () => {
  beforeEach(() => {
    window.localStorage.clear();
    playSpy.mockClear();
    pauseSpy.mockClear();
    // jsdom does not implement media playback; the island only needs the calls to be observable.
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  it("mounts a video with the resolved source and one track per caption", () => {
    const { container } = renderPlayer();

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/ep-1.mp4",
    );
    expect(container.querySelectorAll("track")).toHaveLength(2);
    expect(container.querySelector('track[srcLang="bn"]')).toHaveAttribute("default");
  });

  it("exposes the scrubber as a labelled range input", () => {
    renderPlayer();

    expect(screen.getByRole("slider", { name: /seek/i })).toHaveAttribute("type", "range");
  });

  it("starts playback from the keyboard", () => {
    const { container } = renderPlayer();

    fireEvent.keyDown(container.firstElementChild as Element, { key: "k" });

    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("toggles mute from the keyboard", () => {
    const { container } = renderPlayer();

    fireEvent.keyDown(container.firstElementChild as Element, { key: "m" });

    expect(container.querySelector("video")).toHaveProperty("muted", true);
  });
});

/*
 * S1 — the buffering indicator. The timings (150 ms show delay, 400 ms seek delay, 500 ms minimum
 * visible, 8 s stall threshold) are the contract; these tests pin the delays so a flicker or a
 * flicker-free scrub cannot regress unnoticed. See
 * docs/plans/2026-12-02-video-experience-improvements.md (§S1).
 */
describe("watch player buffering indicator", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function scrim(container: HTMLElement): HTMLElement {
    return container.querySelector(".okkhor-buffer-scrim") as HTMLElement;
  }

  it("waits out the show delay before the ring appears", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    expect(scrim(container)).toHaveAttribute("data-visible", "false");

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "false");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Buffering");
  });

  it("never shows the ring when playback recovers inside the delay", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.playing(video);
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(scrim(container)).toHaveAttribute("data-visible", "false");
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("holds the ring for the minimum visible time before hiding", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "true");

    fireEvent.playing(video);
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "false");
  });

  it("gives a seek the longer delay so scrubbing stays quiet", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.seeking(video);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "false");

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "true");
  });

  it("escalates to a stall message once the threshold passes", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector(".okkhor-buffer-label")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(container.querySelector(".okkhor-buffer-label")).toHaveTextContent(
      "Still loading. Your connection may be slow.",
    );
  });

  it("drops the ring and fails the player on a media error", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(scrim(container)).toHaveAttribute("data-visible", "true");

    fireEvent.error(video);

    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
  });
});
