import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WatchPlayer } from "@/src/modules/experience/ui/consumer/watch-player";

const startLoad = vi.fn();
const loadSource = vi.fn();
const recoverMediaError = vi.fn();
let errorHandler: ((event: unknown, data: unknown) => void) | undefined;

const hlsMock = {
  __esModule: true,
  default: Object.assign(
    class {
      static isSupported: () => boolean = () => true;
      static Events: { ERROR: string; MANIFEST_PARSED: string } = {
        ERROR: "hlsError",
        MANIFEST_PARSED: "hlsManifestParsed",
      };
      static ErrorTypes: { NETWORK_ERROR: string; MEDIA_ERROR: string } = {
        NETWORK_ERROR: "networkError",
        MEDIA_ERROR: "mediaError",
      };
      startLoad = startLoad;
      loadSource = loadSource;
      recoverMediaError = recoverMediaError;
      attachMedia = vi.fn();
      destroy = vi.fn();
      autoLevelCapping = -1;
      levels: { height?: number }[] = [];
      on = (event: string, handler: (event: unknown, data: unknown) => void) => {
        // Capture only the error handler: the island also subscribes to MANIFEST_PARSED for the
        // tier quality cap (§4.5-4), which must not shadow the recovery path under test.
        if (event === "hlsError") {
          errorHandler = handler;
        }
      };
    },
    {},
  ),
};

vi.mock("hls.js", () => hlsMock);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("watch player recovery", () => {
  const beacon = vi.fn(() => true);

  beforeEach(() => {
    startLoad.mockClear();
    loadSource.mockClear();
    recoverMediaError.mockClear();
    errorHandler = undefined;
    vi.stubGlobal("navigator", { sendBeacon: beacon });
    HTMLMediaElement.prototype.canPlayType = () => "";
    HTMLMediaElement.prototype.load = vi.fn();
  });

  afterEach(() => vi.unstubAllGlobals());

  function renderHlsPlayer() {
    // jsdom's <video> reports no native HLS support, so the island takes the hls.js path.
    return render(
      <WatchPlayer
        id="ep-1"
        title="Adaptive"
        posterSrc="/images/archive-hero.webp"
        source={{ kind: "hls", src: "/api/media/hls/ep-1/master.m3u8" }}
        captions={[]}
      />,
    );
  }

  it("retries a fatal network error and emits playback_recovery", async () => {
    renderHlsPlayer();

    await waitFor(() => expect(errorHandler).toBeDefined());
    act(() => {
      errorHandler?.({}, { fatal: true, type: "networkError" });
    });

    expect(startLoad).toHaveBeenCalledTimes(1);
    expect(beacon).toHaveBeenCalled();
  });

  it("re-brokers the playlist on a 403 and only fails past the budget", async () => {
    renderHlsPlayer();

    await waitFor(() => expect(errorHandler).toBeDefined());

    // The attach itself calls `loadSource` once; clear it so the count reflects only recoveries.
    loadSource.mockClear();

    // Three 403s: two recoveries, then terminal.
    act(() => {
      errorHandler?.({}, { fatal: true, type: "networkError", response: { code: 403 } });
      errorHandler?.({}, { fatal: true, type: "networkError", response: { code: 403 } });
      errorHandler?.({}, { fatal: true, type: "networkError", response: { code: 403 } });
    });

    expect(loadSource).toHaveBeenCalledTimes(2);
  });

  it("applies the account resume position only once the HLS manifest is seekable (US-5.1)", () => {
    const { container } = render(
      <WatchPlayer
        id="ep-1"
        title="Adaptive"
        posterSrc="/images/archive-hero.webp"
        source={{ kind: "hls", src: "/api/media/hls/ep-1/master.m3u8" }}
        captions={[]}
        episodeId="ep-1"
        initialResumeSeconds={30}
      />,
    );
    const video = container.querySelector("video") as HTMLVideoElement;

    // A seek before the manifest attaches would be dropped by the browser, so the island waits.
    expect(video.currentTime).toBe(0);

    fireEvent.loadedMetadata(video);

    expect(video.currentTime).toBe(30);
  });
});
