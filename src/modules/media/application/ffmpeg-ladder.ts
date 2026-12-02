/**
 * The HLS ladder (`§4.3`): a small, deterministic set of renditions every self-hosted transcode
 * produces. It is data, not code, so the ladder changes in one place and the ffmpeg argv is a pure
 * function of it (`buildHlsTranscodeArgs`).
 */
export type HlsRendition = {
  name: string;
  width: number;
  height: number;
  videoBitrateKbps: number;
  maxRateKbps: number;
  bufferSizeKbps: number;
  audioBitrateKbps: number;
};

/** Three rungs: a data-saver floor, a mid rung, and a desktop rung. Ascending by resolution. */
export const HLS_LADDER: readonly HlsRendition[] = [
  {
    name: "240p",
    width: 426,
    height: 240,
    videoBitrateKbps: 300,
    maxRateKbps: 330,
    bufferSizeKbps: 600,
    audioBitrateKbps: 64,
  },
  {
    name: "360p",
    width: 640,
    height: 360,
    videoBitrateKbps: 700,
    maxRateKbps: 770,
    bufferSizeKbps: 1400,
    audioBitrateKbps: 96,
  },
  {
    name: "480p",
    width: 854,
    height: 480,
    videoBitrateKbps: 1200,
    maxRateKbps: 1320,
    bufferSizeKbps: 2400,
    audioBitrateKbps: 128,
  },
];

/** 6s segments: short enough to start fast, long enough to keep request counts sane. */
export const HLS_SEGMENT_SECONDS = 6;

export type HlsTranscodeInput = {
  /** The local path of the downloaded mezzanine source. */
  inputPath: string;
  /** The local output directory; ffmpeg writes `<name>/index.m3u8` and segments beneath it. */
  outputDir: string;
};

/**
 * Builds the ffmpeg argv that turns one mezzanine into the full ladder plus a master playlist. A
 * single invocation splits the source, encodes every rendition, and writes `master.m3u8` with
 * `-var_stream_map`, so one process produces a coherent, self-referencing VOD (`§4.3`).
 */
export function buildHlsTranscodeArgs({ inputPath, outputDir }: HlsTranscodeInput): string[] {
  const splitOutputs = HLS_LADDER.map((_, index) => `[v${index}]`).join("");
  const scaleFilters = HLS_LADDER.map(
    (rendition, index) => `[v${index}]scale=w=${rendition.width}:h=${rendition.height}[v${index}out]`,
  ).join(";");
  const filterComplex = `[0:v]split=${HLS_LADDER.length}${splitOutputs};${scaleFilters}`;

  const args: string[] = ["-y", "-i", inputPath, "-filter_complex", filterComplex];

  HLS_LADDER.forEach((rendition, index) => {
    args.push(
      "-map",
      `[v${index}out]`,
      `-c:v:${index}`,
      "libx264",
      `-b:v:${index}`,
      `${rendition.videoBitrateKbps}k`,
      `-maxrate:v:${index}`,
      `${rendition.maxRateKbps}k`,
      `-bufsize:v:${index}`,
      `${rendition.bufferSizeKbps}k`,
    );
  });

  HLS_LADDER.forEach((rendition, index) => {
    args.push("-map", "a:0", `-c:a:${index}`, "aac", `-b:a:${index}`, `${rendition.audioBitrateKbps}k`);
  });

  args.push(
    "-var_stream_map",
    HLS_LADDER.map((_, index) => `v:${index},a:${index}`).join(" "),
    "-master_pl_name",
    "master.m3u8",
    "-f",
    "hls",
    "-hls_time",
    String(HLS_SEGMENT_SECONDS),
    "-hls_playlist_type",
    "vod",
    "-hls_segment_filename",
    `${outputDir}/%v/segment_%03d.ts`,
    `${outputDir}/%v/index.m3u8`,
  );

  return args;
}
