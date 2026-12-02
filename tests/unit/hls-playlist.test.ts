import { rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";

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
    const result = await rewriteHlsPlaylist({ playlist: MASTER, basePrefix: "media/ep-1/hls", sign });

    expect(result).toContain("#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240");
    expect(result).toContain("https://cdn.test/media/ep-1/hls/240p/index.m3u8?sig=abc");
    expect(result).toContain("https://cdn.test/media/ep-1/hls/360p/index.m3u8?sig=abc");
  });

  it("rewrites URI attributes on an EXT-X-MEDIA line", async () => {
    const playlist = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",URI="audio/index.m3u8"\n';

    const result = await rewriteHlsPlaylist({ playlist, basePrefix: "media/ep-1/hls", sign });

    expect(result).toContain('URI="https://cdn.test/media/ep-1/hls/audio/index.m3u8?sig=abc"');
  });

  it("leaves an already-absolute URI untouched", async () => {
    const playlist = "#EXTM3U\nhttps://elsewhere.test/stream.m3u8\n";

    const result = await rewriteHlsPlaylist({ playlist, basePrefix: "media/ep-1/hls", sign });

    expect(result).toContain("https://elsewhere.test/stream.m3u8");
  });
});
