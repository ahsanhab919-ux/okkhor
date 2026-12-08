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

/**
 * Five rungs, ascending by resolution, top rung 1080p — the highest rendition a membership tier can
 * actually be capped to (`maxVideoHeight` 720 mobile / 1080 standard / 2160 premium), so the tier
 * cap binds to a real rung instead of always resolving to the ladder's ceiling. The ladder stops at
 * 1080p because a single mezzanine is ingested and the tier ceiling above 1080p is met by the top
 * rung. 4K would need an HLG/HDR-aware pipeline that the ingestion surface does not yet carry.
 */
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
  {
    name: "720p",
    width: 1280,
    height: 720,
    videoBitrateKbps: 2800,
    maxRateKbps: 3080,
    bufferSizeKbps: 5600,
    audioBitrateKbps: 128,
  },
  {
    name: "1080p",
    width: 1920,
    height: 1080,
    videoBitrateKbps: 5000,
    maxRateKbps: 5500,
    bufferSizeKbps: 10000,
    audioBitrateKbps: 192,
  },
];

/** 6s segments: short enough to start fast, long enough to keep request counts sane. */
export const HLS_SEGMENT_SECONDS = 6;

/** x264 speed/quality tradeoff — `veryfast` keeps a single-box launch pipeline ahead of arrival. */
export const HLS_ENCODE_PRESET = "veryfast";

/** `high` profile for every rung: universally decodable yet better compression than `main`. */
export const HLS_ENCODE_PROFILE = "high";

/**
 * Keyframes are forced onto each segment boundary (`t` is source time; a new keyframe every
 * `HLS_SEGMENT_SECONDS`), so every rendition's segments start at a random-access point. Paired with
 * `-sc_threshold 0` (scene-cut keyframes off) the GOP cadence stays regular, which keeps ABR
 * switches and seeks landing on clean boundaries. This holds without assuming a frame rate, unlike
 * `-g <frames>`, which would misalign on a variable-fps source.
 */
export const HLS_KEYFRAME_EXPRESSION = `expr:gte(t,n_forced*${HLS_SEGMENT_SECONDS})`;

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
      `-preset:v:${index}`,
      HLS_ENCODE_PRESET,
      `-profile:v:${index}`,
      HLS_ENCODE_PROFILE,
      `-sc_threshold:v:${index}`,
      "0",
      `-force_key_frames:v:${index}`,
      HLS_KEYFRAME_EXPRESSION,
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
    // MPEG-TS packaging is kept over fMP4/CMAF for now: TS is playable by every target, needs no
    // init segment, and the variant broker already signs `.ts` URIs. fMP4/CMAF's smaller overhead
    // and `EXT-X-MAP` init segment are a follow-up (ROADMAP §4), not a launch blocker.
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
