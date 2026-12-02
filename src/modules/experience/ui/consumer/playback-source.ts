/**
 * The single place that knows how a stored `videoProvider` maps to a browser-playable source.
 * Any future streaming adapter is added here and nowhere else.
 *
 * - `url` → a progressive file the `<video>` element plays directly.
 * - `hls` → the gated master-playlist route (`§4.3`). The episode's reference is the storage key
 *   `media/{episodeId}/hls/master.m3u8`; it is turned into the access-checked delivery URL the
 *   player attaches to (hls.js, or native HLS on Safari).
 */
export type PlaybackSource =
  | { kind: "file"; src: string }
  | { kind: "hls"; src: string }
  | { kind: "unavailable" };

/**
 * Mirrors `HLS_VIDEO_PROVIDER` (`src/modules/media/application/hls-playlist.ts`) without importing
 * server code into the client bundle.
 */
const HLS_PROVIDER = "hls";

/** `media/{episodeId}/hls/master.m3u8` → the episode id. */
const MASTER_REFERENCE = /^media\/(.+)\/hls\/master\.m3u8$/;

export function resolvePlaybackSource(episode: {
  videoProvider?: string;
  videoReference?: string;
}): PlaybackSource {
  if (episode.videoProvider === HLS_PROVIDER && episode.videoReference) {
    const match = MASTER_REFERENCE.exec(episode.videoReference);

    if (match) {
      return { kind: "hls", src: `/api/media/hls/${match[1]}/master.m3u8` };
    }
  }

  if (episode.videoProvider === "url" && episode.videoReference) {
    return { kind: "file", src: episode.videoReference };
  }

  return { kind: "unavailable" };
}
