import { describe, expect, it } from "vitest";

import { resolvePlaybackSource } from "@/src/modules/experience/ui/consumer/playback-source";

describe("resolvePlaybackSource", () => {
  it("resolves a url provider with a reference to a playable file", () => {
    expect(
      resolvePlaybackSource({
        videoProvider: "url",
        videoReference: "https://cdn.example.test/episode-1.mp4",
      }),
    ).toEqual({ kind: "file", src: "https://cdn.example.test/episode-1.mp4" });
  });

  it("returns unavailable when a url provider carries no reference", () => {
    expect(resolvePlaybackSource({ videoProvider: "url" })).toEqual({ kind: "unavailable" });
  });

  it("returns unavailable for a provider with no adapter", () => {
    expect(resolvePlaybackSource({ videoProvider: "mux", videoReference: "abc123" })).toEqual({
      kind: "unavailable",
    });
  });

  it("returns unavailable when no provider is recorded", () => {
    expect(resolvePlaybackSource({})).toEqual({ kind: "unavailable" });
  });

  it("resolves an hls provider to the gated master-playlist delivery route", () => {
    expect(
      resolvePlaybackSource({ videoProvider: "hls", videoReference: "media/ep-7/hls/master.m3u8" }),
    ).toEqual({ kind: "hls", src: "/api/media/hls/ep-7/master.m3u8" });
  });

  it("routes multi-segment batch/asset hls keys by episodeId instead of embedding slashes", () => {
    expect(
      resolvePlaybackSource({
        episodeId: "ep-9",
        videoProvider: "hls",
        videoReference: "media/batch-1/asset-1/hls/master.m3u8",
      }),
    ).toEqual({ kind: "hls", src: "/api/media/hls/ep-9/master.m3u8" });
  });

  it("returns unavailable for a multi-segment hls key when episodeId is missing", () => {
    expect(
      resolvePlaybackSource({
        videoProvider: "hls",
        videoReference: "media/batch-1/asset-1/hls/master.m3u8",
      }),
    ).toEqual({ kind: "unavailable" });
  });

  it("returns unavailable for an hls reference that is not a master playlist", () => {
    expect(
      resolvePlaybackSource({ videoProvider: "hls", videoReference: "media/ep-7/hls/index.m3u8" }),
    ).toEqual({ kind: "unavailable" });
  });

  it("returns unavailable for an hls provider with no reference", () => {
    expect(resolvePlaybackSource({ videoProvider: "hls" })).toEqual({ kind: "unavailable" });
  });
});
