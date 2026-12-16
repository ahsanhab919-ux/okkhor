import {
  filterHlsVariants,
  inferRenditionHeight,
  parseHlsVariantHeights,
  rewriteHlsPlaylist,
} from "@/src/modules/media/application/hls-playlist";

const sign = async (key: string) => `https://cdn.test/${key}?sig=abc`;

const MASTER = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240",
  "240p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "",
].join("\n");

describe("rewriteHlsPlaylist", () => {
  it("signs each variant URI against the base prefix and leaves tags intact", async () => {
    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: MASTER,
      basePrefix: "media/ep-1/hls",
      sign,
    });

    expect(playlist).toContain("#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240");
    expect(playlist).toContain("https://cdn.test/media/ep-1/hls/240p/index.m3u8?sig=abc");
    expect(playlist).toContain("https://cdn.test/media/ep-1/hls/360p/index.m3u8?sig=abc");
    expect(dropped).toEqual([]);
    expect(kept).toBe(2);
  });

  it("rewrites URI attributes on an EXT-X-MEDIA line", async () => {
    const playlist = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",URI="audio/index.m3u8"\n';

    const { playlist: rewritten } = await rewriteHlsPlaylist({
      playlist,
      basePrefix: "media/ep-1/hls",
      sign,
    });

    expect(rewritten).toContain('URI="https://cdn.test/media/ep-1/hls/audio/index.m3u8?sig=abc"');
  });

  it("leaves an already-absolute URI untouched", async () => {
    const playlist = "#EXTM3U\nhttps://elsewhere.test/stream.m3u8\n";

    const { playlist: rewritten, kept } = await rewriteHlsPlaylist({
      playlist,
      basePrefix: "media/ep-1/hls",
      sign,
    });

    expect(rewritten).toContain("https://elsewhere.test/stream.m3u8");
    expect(kept).toBe(0);
  });

  it("drops a URI whose signature fails and keeps the survivors", async () => {
    const flaky = async (key: string) => {
      if (key.endsWith("240p/index.m3u8")) {
        throw new Error("presign failed");
      }

      return `https://cdn.test/${key}?sig=abc`;
    };

    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: MASTER,
      basePrefix: "media/ep-1/hls",
      sign: flaky,
    });

    expect(playlist).not.toContain("240p/index.m3u8");
    expect(playlist).toContain("https://cdn.test/media/ep-1/hls/360p/index.m3u8?sig=abc");
    expect(dropped).toEqual([{ key: "media/ep-1/hls/240p/index.m3u8", error: "presign failed" }]);
    expect(kept).toBe(1);
  });

  it("reports zero survivors when every URI fails", async () => {
    const failing = async () => {
      throw new Error("presign failed");
    };

    const { dropped, kept } = await rewriteHlsPlaylist({
      playlist: MASTER,
      basePrefix: "media/ep-1/hls",
      sign: failing,
    });

    expect(dropped).toHaveLength(2);
    expect(kept).toBe(0);
  });
});

const MASTER_FULL = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720",
  "720p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
  "1080p/index.m3u8",
  "",
].join("\n");

describe("filterHlsVariants", () => {
  it("withholds the variants taller than the cap and keeps the rest", () => {
    const { playlist, removed } = filterHlsVariants(MASTER_FULL, 720);

    expect(playlist).toContain("RESOLUTION=640x360");
    expect(playlist).toContain("RESOLUTION=1280x720");
    expect(playlist).not.toContain("RESOLUTION=1920x1080");
    expect(playlist).not.toContain("1080p/index.m3u8");
    expect(removed).toEqual(["1080p/index.m3u8"]);
  });

  it("keeps a variant whose resolution cannot be read", () => {
    const playlist = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000\n1080p/index.m3u8\n";

    expect(filterHlsVariants(playlist, 720).removed).toEqual([]);
  });
});

describe("parseHlsVariantHeights", () => {
  it("maps each variant token to its declared resolution height", () => {
    const heights = parseHlsVariantHeights(MASTER_FULL);

    expect(heights.get("360p")).toBe(360);
    expect(heights.get("720p")).toBe(720);
    expect(heights.get("1080p")).toBe(1080);
  });

  it("maps numeric variant tokens as the master broker rewrites them", () => {
    const playlist = [
      "#EXTM3U",
      "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240",
      "0/index.m3u8",
      "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
      "1/index.m3u8",
      "",
    ].join("\n");

    expect(parseHlsVariantHeights(playlist).get("1")).toBe(1080);
  });

  it("omits a variant whose resolution cannot be read", () => {
    const playlist = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000\n1080p/index.m3u8\n";

    expect(parseHlsVariantHeights(playlist).size).toBe(0);
  });
});

describe("inferRenditionHeight", () => {
  it("reads the height a rendition token names, case-insensitively", () => {
    expect(inferRenditionHeight("1080p")).toBe(1080);
    expect(inferRenditionHeight("720P")).toBe(720);
  });

  it("returns undefined for a token that names no height", () => {
    expect(inferRenditionHeight("0")).toBeUndefined();
    expect(inferRenditionHeight("audio")).toBeUndefined();
  });
});
