/**
 * The single place that knows how a stored `videoProvider` maps to a browser-playable source.
 * Any future streaming adapter is added here and nowhere else.
 *
 * - `url` → a progressive file the `<video>` element plays directly.
 * - `hls` → the gated master-playlist route (`§4.3`). The episode's reference is a storage key
 *   ending in `/hls/master.m3u8` (e.g. `media/{batchId}/{assetId}/hls/master.m3u8`); it routes by
 *   `episodeId` to `/api/media/hls/{episodeId}/master.m3u8`.
 * - `stream` → the Cloudflare Stream lane (hybrid spec D10). The player fetches
 *   `/api/media/stream/{episodeId}/token` and loads the Stream player with the returned token, so the
 *   source carries only the episode id — never a uid or a secret.
 */
export type PlaybackSource =
  | { kind: "file"; src: string }
  | { kind: "hls"; src: string }
  | { kind: "stream"; episodeId: string }
  | { kind: "unavailable" };

/**
 * Mirrors `HLS_VIDEO_PROVIDER` (`src/modules/media/application/hls-playlist.ts`) without importing
 * server code into the client bundle.
 */
const HLS_PROVIDER = "hls";

/**
 * Mirrors `STREAM_VIDEO_PROVIDER` (`src/modules/media/application/stream-token.ts`) without importing
 * server code into the client bundle.
 */
const STREAM_PROVIDER = "stream";

/** `media/.../hls/master.m3u8` → the prefix segment(s) before `/hls/master.m3u8`. */
const MASTER_REFERENCE = /^media\/(.+)\/hls\/master\.m3u8$/;

export function resolvePlaybackSource(episode: {
  episodeId?: string;
  videoProvider?: string;
  videoReference?: string;
}): PlaybackSource {
  if (episode.videoProvider === HLS_PROVIDER && episode.videoReference) {
    const match = MASTER_REFERENCE.exec(episode.videoReference);

    if (match) {
      const targetId = episode.episodeId?.trim() || (!match[1].includes("/") ? match[1] : undefined);

      if (targetId) {
        return { kind: "hls", src: `/api/media/hls/${encodeURIComponent(targetId)}/master.m3u8` };
      }
    }
  }

  if (episode.videoProvider === "url" && episode.videoReference) {
    return { kind: "file", src: episode.videoReference };
  }

  if (episode.videoProvider === STREAM_PROVIDER) {
    const episodeId = episode.episodeId?.trim();

    if (episodeId) {
      return { kind: "stream", episodeId };
    }
  }

  return { kind: "unavailable" };
}
