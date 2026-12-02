import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  WatchPlayer,
  type WatchPlayerProps,
} from "@/src/modules/experience/ui/consumer/watch-player";
import { writeWatchProgress } from "@/src/modules/experience/ui/consumer/watch-state";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const playSpy = vi.fn(async () => {});
const pauseSpy = vi.fn(() => {});

function renderPlayer(overrides: Partial<WatchPlayerProps> = {}) {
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
      {...overrides}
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

    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });
});

/*
 * Account-backed resume and telemetry. The island always writes to the device, but when it is
 * handed a published `episodeId` it also pushes progress to `POST /api/watch/progress` (throttled
 * to a 15s interval, plus an unmount flush) so resume follows the member across devices. The
 * device-local position still wins on restore, so a per-device position is never clobbered.
 */
describe("watch player account sync", () => {
  const fetchSpy = vi.fn(async () => undefined);

  beforeEach(() => {
    window.localStorage.clear();
    fetchSpy.mockClear();
    vi.stubGlobal("fetch", fetchSpy);
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function postedBodies(): Record<string, unknown>[] {
    const calls = fetchSpy.mock.calls as unknown as [string, RequestInit][];
    return calls.map((call) => JSON.parse(String(call[1].body)) as Record<string, unknown>);
  }

  /** jsdom exposes `duration` as a getter-only prototype property; shadow it per element. */
  function setDuration(video: HTMLVideoElement, seconds: number): void {
    Object.defineProperty(video, "duration", { value: seconds, configurable: true });
  }

  it("resumes from the account position when the device has none", () => {
    const { container } = renderPlayer({ episodeId: "ep-1", initialResumeSeconds: 30 });

    expect((container.querySelector("video") as HTMLVideoElement).currentTime).toBe(30);
  });

  it("lets the device position win over the account position", () => {
    writeWatchProgress("ep-1", 45, 600);

    const { container } = renderPlayer({ episodeId: "ep-1", initialResumeSeconds: 30 });

    expect((container.querySelector("video") as HTMLVideoElement).currentTime).toBe(45);
  });

  it("does not write to the account without a published episode id", () => {
    const { container } = renderPlayer({ initialResumeSeconds: 30 });
    const video = container.querySelector("video") as HTMLVideoElement;

    video.currentTime = 120;
    setDuration(video, 600);
    fireEvent.timeUpdate(video);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("pushes throttled progress to the account while playing", () => {
    const { container } = renderPlayer({ episodeId: "ep-1" });
    const video = container.querySelector("video") as HTMLVideoElement;

    video.currentTime = 120;
    setDuration(video, 600);
    fireEvent.timeUpdate(video);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/watch/progress");
    expect(postedBodies()[0]).toEqual({
      episodeId: "ep-1",
      positionSeconds: 120,
      completed: false,
    });
  });

  it("marks the account complete when the episode ends", () => {
    const { container } = renderPlayer({ episodeId: "ep-1" });
    const video = container.querySelector("video") as HTMLVideoElement;

    setDuration(video, 600);
    fireEvent.timeUpdate(video);
    video.currentTime = 600;
    fireEvent.ended(video);

    expect(postedBodies()).toContainEqual({
      episodeId: "ep-1",
      positionSeconds: 600,
      completed: true,
    });
  });

  it("flushes the latest position to the account on unmount", () => {
    const { container, unmount } = renderPlayer({ episodeId: "ep-1" });
    const video = container.querySelector("video") as HTMLVideoElement;

    video.currentTime = 200;
    setDuration(video, 600);
    fireEvent.timeUpdate(video);
    fetchSpy.mockClear();

    unmount();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(postedBodies()[0]).toEqual({
      episodeId: "ep-1",
      positionSeconds: 200,
      completed: false,
    });
  });
});
