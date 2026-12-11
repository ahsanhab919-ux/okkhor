import {
  HLS_ENCODE_PRESET,
  HLS_ENCODE_PROFILE,
  HLS_KEYFRAME_EXPRESSION,
  HLS_LADDER,
  buildHlsTranscodeArgs,
} from "@/src/modules/media/application/ffmpeg-ladder";

describe("ffmpeg HLS ladder builder", () => {
  const args = buildHlsTranscodeArgs({ inputPath: "/tmp/in.mp4", outputDir: "/tmp/out" });

  it("keeps the ladder in ascending resolution", () => {
    const heights = HLS_LADDER.map((rendition) => rendition.height);

    expect(HLS_LADDER.length).toBeGreaterThanOrEqual(3);
    expect(heights).toEqual([...heights].sort((left, right) => left - right));
  });

  it("tops out at 1080p so the tier cap binds to a real rung", () => {
    expect(HLS_LADDER[HLS_LADDER.length - 1].height).toBe(1080);
  });

  it("emits one x264 output per rendition with its bitrate cap", () => {
    HLS_LADDER.forEach((rendition, index) => {
      expect(args).toContain(`-b:v:${index}`);
      expect(args).toContain(`${rendition.videoBitrateKbps}k`);
      expect(args).toContain(`-maxrate:v:${index}`);
    });
  });

  it("applies encode tuning and keyframe alignment to every rendition", () => {
    HLS_LADDER.forEach((_, index) => {
      expect(args[args.indexOf(`-preset:v:${index}`) + 1]).toBe(HLS_ENCODE_PRESET);
      expect(args[args.indexOf(`-profile:v:${index}`) + 1]).toBe(HLS_ENCODE_PROFILE);
      expect(args[args.indexOf(`-sc_threshold:v:${index}`) + 1]).toBe("0");
      expect(args[args.indexOf(`-force_key_frames:v:${index}`) + 1]).toBe(HLS_KEYFRAME_EXPRESSION);
    });
  });

  it("writes a single-command VOD master playlist named master.m3u8", () => {
    expect(args).toContain("-master_pl_name");
    expect(args).toContain("master.m3u8");
    expect(args).toContain("vod");
    expect(args[args.indexOf("-hls_time") + 1]).toBe("6");
  });

  it("maps every variant and its audio into the stream map", () => {
    const streamMap = args[args.indexOf("-var_stream_map") + 1];

    expect(streamMap.split(" ")).toHaveLength(HLS_LADDER.length);
    expect(streamMap).toContain("v:0,a:0");
  });

  it("writes segments beneath the output directory", () => {
    expect(args[args.indexOf("-hls_segment_filename") + 1]).toBe("/tmp/out/%v/segment_%03d.ts");
  });
});
