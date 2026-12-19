import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

/** The reduced-motion tests overwrite this; restore it so the override never leaks across suites. */
const originalMatchMedia = window.matchMedia;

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
    expect(container.querySelector("video")).toHaveAttribute("crossorigin", "anonymous");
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

  it("frames the player as a borderless black surface", () => {
    const { container } = renderPlayer();

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("border-white/10");
  });

  it("stacks player chrome in a non-overlapping flex column with mobile-visible mute and sticky-header clearance", () => {
    const { container } = renderPlayer();

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("isolate");
    expect(root.className).toContain("scroll-mt-20");

    const chrome = screen.getByTestId("player-chrome");
    expect(chrome.className).toContain("flex");
    expect(chrome.className).toContain("flex-col");
    expect(chrome.className).toContain("justify-between");
    expect(chrome.className).toContain("z-10");

    // Top bar, center transport, and bottom control bar are distinct flex siblings so the seek bar
    // cannot cover the center Play/Pause button on 390px viewports.
    const [topBar, centerTransport, bottomBar] = Array.from(chrome.children) as HTMLElement[];
    expect(topBar.className).toContain("shrink-0");
    expect(centerTransport.className).toContain("flex-1");
    expect(bottomBar.className).toContain("shrink-0");

    const seek = screen.getByRole("slider", { name: /seek/i });
    expect(bottomBar.contains(seek)).toBe(true);
    expect(seek.className).toContain("h-7");
    expect(seek.className).toContain("scroll-mt-20");

    const playButtons = screen.getAllByRole("button", { name: /^play$/i });
    expect(playButtons).toHaveLength(2);
    expect(centerTransport.contains(playButtons[0])).toBe(true);
    expect(bottomBar.contains(playButtons[1])).toBe(true);
    for (const button of playButtons) {
      expect(button.className).toContain("scroll-mt-20");
    }

    const muteButton = screen.getByRole("button", { name: /^mute$/i });
    expect(bottomBar.contains(muteButton)).toBe(true);
    expect(muteButton.className.split(/\s+/)).not.toContain("hidden");
    expect(muteButton.className).toContain("scroll-mt-20");

    fireEvent.click(playButtons[0]);
    expect(playSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(muteButton);
    expect(container.querySelector("video")).toHaveProperty("muted", true);
  });
});

/*
 * S1 — the buffering indicator. The timings (150 ms show delay, 400 ms seek delay, 500 ms minimum
 * visible, 8 s stall threshold) are the contract; these tests pin the delays so a flicker or a
 * flicker-free scrub cannot regress unnoticed. See
 * docs/archive/plans/2026-12-02-video-experience-improvements.md (§S1).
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

  it("renders the compact brand loader ring without cluttering the buffering scrim with a full lockup", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(150);
    });

    expect(scrim(container).querySelector(".okkhor-buffer-ring")).not.toBeNull();
    expect(scrim(container).querySelector(".okkhor-brand-lockup")).toBeNull();
  });
});

/*
 * D4/D10 — the persistent watermark is a decoration for the full player only; the hero `compact`
 * variant renders no interactive chrome and no watermark.
 */
describe("watch player brand watermark", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders for the normal player and is suppressed under compact", () => {
    const { container, unmount } = renderPlayer();
    expect(container.querySelector(".okkhor-brand-watermark")).not.toBeNull();
    unmount();

    const { container: hero } = renderPlayer({ compact: true });
    expect(hero.querySelector(".okkhor-brand-watermark")).toBeNull();
  });
});

/*
 * The compact backdrop is chrome-free except for one explicit opt-in: `showMuteControl` adds a
 * single Mute/Unmute button so an autoplay-muted billboard can be silenced. It is off by default,
 * so the chrome-free contract above stays intact unless a caller asks for exactly this control.
 */
describe("watch player compact mute control", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders no mute button under compact unless the caller opts in", () => {
    const { container } = renderPlayer({ compact: true });

    expect(screen.queryByRole("button", { name: /mute/i })).toBeNull();
    expect(container.querySelector('[aria-label="Mute"]')).toBeNull();
  });

  it("toggles mute when opted in on the compact backdrop", () => {
    const { container } = renderPlayer({
      compact: true,
      showMuteControl: true,
      autoplayMuted: true,
    });

    // Autoplay-muted leaves the billboard silent and offering to unmute.
    expect(container.querySelector("video")).toHaveProperty("muted", true);
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));

    expect(container.querySelector("video")).toHaveProperty("muted", false);
    expect(screen.getByRole("button", { name: "Mute" })).toBeInTheDocument();
  });
});

/*
 * D3/D6 — the intro sting. It must hold past the beat when the video has not reached canplay, and
 * yield only once canplay has fired AND the beat has elapsed; reduced motion skips the beat.
 */
describe("watch player brand intro", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.matchMedia = originalMatchMedia;
  });

  const intro = (container: HTMLElement) => container.querySelector(".okkhor-brand-intro");

  it("holds the sting past the beat until canplay, then dismisses", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    expect(intro(container)).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    // The beat elapsed, but the video has not reached canplay — the sting still holds.
    expect(intro(container)).toHaveAttribute("data-dismissed", "false");

    fireEvent.canPlay(video);
    expect(intro(container)).toHaveAttribute("data-dismissed", "true");

    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(intro(container)).toBeNull();
  });

  it("skips the beat and shows the static lockup under reduced motion", () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    expect(container.querySelector('img[src="/brand/okkhor-loader-static.svg"]')).not.toBeNull();

    fireEvent.canPlay(video);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(intro(container)).toBeNull();
  });
});

/*
 * D5/D6 — the branded end-card. Within the final 20s with a nextUp it replaces the small card; its
 * Cancel dismisses the takeover (and suppresses auto-advance); reduced motion shows no countdown.
 */
describe("watch player brand endcard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.matchMedia = originalMatchMedia;
  });

  const nextUp = { id: "ep-2", title: "The next episode", posterSrc: "/images/archive-hero.webp" };

  function setDuration(video: HTMLVideoElement, seconds: number): void {
    Object.defineProperty(video, "duration", { value: seconds, configurable: true });
  }

  it("replaces the small card with the takeover inside the next-up window, and Cancel dismisses it", () => {
    const { container } = renderPlayer({ nextUp });
    const video = container.querySelector("video") as HTMLVideoElement;

    setDuration(video, 600);
    video.currentTime = 590; // 10s left — inside the 20s window
    fireEvent.timeUpdate(video);

    expect(container.querySelector(".okkhor-brand-endcard")).not.toBeNull();
    // Missing labels fall back to the English defaults (D7).
    expect(container.querySelector(".okkhor-brand-endcard-count")).toHaveTextContent("Next in 10s");

    fireEvent.click(
      container.querySelector(".okkhor-brand-endcard-cancel") as HTMLButtonElement,
    );
    expect(container.querySelector(".okkhor-brand-endcard")).toBeNull();
  });

  it("shows an explicit Play next and no countdown under reduced motion", () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const { container } = renderPlayer({ nextUp });
    const video = container.querySelector("video") as HTMLVideoElement;

    setDuration(video, 600);
    video.currentTime = 590;
    fireEvent.timeUpdate(video);

    expect(container.querySelector(".okkhor-brand-endcard-count")).toBeNull();
    expect(container.querySelector(".okkhor-brand-endcard-cta")).toHaveTextContent("Play next");
  });
});

/*
 * A10 — the speed and caption controls are ARIA menus (`role="menu"` of `menuitemradio`), not plain
 * buttons; the seek bar carries a real buffered track and a time tooltip.
 */
describe("watch player a11y controls", () => {
  beforeEach(() => {
    window.localStorage.clear();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  it("opens the speed control as a menu and applies the chosen rate", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.click(screen.getByRole("button", { name: /playback speed/i }));

    const options = screen.getAllByRole("menuitemradio");
    expect(options).toHaveLength(6);
    expect(screen.getByRole("menuitemradio", { name: "1×" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    fireEvent.click(screen.getByRole("menuitemradio", { name: "2×" }));

    expect(video.playbackRate).toBe(2);
    expect(screen.getByRole("button", { name: /playback speed/i })).toHaveTextContent("2×");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("lists the episode's real caption languages plus an explicit Off option", () => {
    renderPlayer();

    fireEvent.click(screen.getByRole("button", { name: /captions and subtitles/i }));

    expect(screen.getByRole("menuitemradio", { name: "বাংলা" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "English" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Off" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Re-opening shows Off as the checked option.
    fireEvent.click(screen.getByRole("button", { name: /captions and subtitles/i }));
    expect(screen.getByRole("menuitemradio", { name: "Off" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("renders no captions menu options when the episode has no tracks", () => {
    renderPlayer({ captions: [] });

    const trigger = screen.getByRole("button", { name: /unavailable/i });
    expect(trigger).toBeDisabled();
  });

  it("renders a buffered track behind the seek bar with the aria value text intact", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    Object.defineProperty(video, "duration", { value: 600, configurable: true });
    Object.defineProperty(video, "buffered", {
      value: { length: 1, end: () => 300 },
      configurable: true,
    });
    video.currentTime = 120;

    fireEvent.timeUpdate(video);
    fireEvent.progress(video);

    const seek = screen.getByRole("slider", { name: /seek/i });
    expect(seek).toHaveAttribute("aria-valuetext", "2:00 of 10:00");

    const buffered = container.querySelector(".okkhor-seek-buffered") as HTMLElement;
    expect(buffered).not.toBeNull();
    expect(buffered.style.width).toBe("50%");
  });
});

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

  // The island also emits analytics at mount (`brand_intro_shown`) via the same `fetch` fallback,
  // so the account assertions look only at the progress endpoint.
  function progressCalls(): [string, RequestInit][] {
    return (fetchSpy.mock.calls as unknown as [string, RequestInit][]).filter(
      (call) => call[0] === "/api/watch/progress",
    );
  }

  function postedBodies(): Record<string, unknown>[] {
    return progressCalls().map((call) => JSON.parse(String(call[1].body)) as Record<string, unknown>);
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

    expect(progressCalls()).toHaveLength(0);
  });

  it("does not write to the account for an anonymous viewer", () => {
    // F5: the write is members-only, so an anonymous viewer on the public Watch page must not fire
    // the request that would answer 401 and log a console error.
    const { container } = renderPlayer({ episodeId: "ep-1", isAuthenticated: false });
    const video = container.querySelector("video") as HTMLVideoElement;

    video.currentTime = 120;
    setDuration(video, 600);
    fireEvent.timeUpdate(video);
    fireEvent.ended(video);

    expect(progressCalls()).toHaveLength(0);
  });

  it("pushes throttled progress to the account while playing", () => {
    const { container } = renderPlayer({ episodeId: "ep-1" });
    const video = container.querySelector("video") as HTMLVideoElement;

    video.currentTime = 120;
    setDuration(video, 600);
    fireEvent.timeUpdate(video);

    expect(progressCalls()).toHaveLength(1);
    expect(progressCalls()[0][0]).toBe("/api/watch/progress");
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

    expect(progressCalls()).toHaveLength(1);
    expect(postedBodies()[0]).toEqual({
      episodeId: "ep-1",
      positionSeconds: 200,
      completed: false,
    });
  });
});

/*
 * §4.5-2 / D5 — the player binds paid delivery to an admitted stream. For a members-only title it
 * opens a stream, shows the "too many devices" dialog when the tier cap refuses it, and releases
 * the stream on unmount. The HLS broker refuses a members-only playlist without an active stream,
 * so this is what lets a paid title actually play.
 */
describe("watch player playback stream binding", () => {
  // jsdom cannot drive hls.js, so the binding tests use a plain file source — the admission effect
  // is independent of the engine, and the HLS attach gate is exercised by the source contract.
  const boundSource = { kind: "file" as const, src: "https://cdn.example.test/ep-3.mp4" };

  function jsonResponse(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }

  beforeEach(() => {
    window.localStorage.clear();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens an admitted stream for a members-only title and releases it on unmount", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === "/api/playback/stream" && init?.method === "POST") {
        return jsonResponse({ streamId: "stream-1" }, 201);
      }

      if (url === "/api/playback/stream/stream-1" && init?.method === "DELETE") {
        return jsonResponse({ released: true }, 200);
      }

      return new Response(null, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = renderPlayer({ streamEpisodeId: "ep-3", source: boundSource });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/playback/stream",
        expect.objectContaining({ method: "POST" }),
      ),
    );

    // Let admission settle so the stream id is captured before unmount releases it.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    unmount();

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/playback/stream/stream-1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });

  it("does not open a stream for a title without a members-only episode", () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    renderPlayer({ source: boundSource });

    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/playback/stream",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows the too-many-devices dialog on a 409 and stops another stream to retry", async () => {
    let posts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === "/api/playback/stream" && init?.method === "POST") {
        posts += 1;

        return posts === 1
          ? jsonResponse(
              {
                denied: "concurrency",
                activeStreams: [{ id: "stream-9", startedAt: "2026-01-01T00:00:00.000Z" }],
              },
              409,
            )
          : jsonResponse({ streamId: "stream-2" }, 201);
      }

      if (url === "/api/playback/stream/stream-9" && init?.method === "DELETE") {
        return jsonResponse({ released: true }, 200);
      }

      return new Response(null, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPlayer({ streamEpisodeId: "ep-3", source: boundSource });

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Watching on too many devices")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Stop" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/playback/stream/stream-9",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});
