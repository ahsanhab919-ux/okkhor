import { NextResponse, type NextRequest } from "next/server";

import {
  authorizePlayback,
  playbackDenialResponse,
} from "@/app/api/media/playback-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { HLS_VIDEO_PROVIDER } from "@/src/modules/media/application/hls-playlist";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

/** The one provider this lane serves. */
const HLS_PROVIDERS: readonly string[] = [HLS_VIDEO_PROVIDER];

/** Long enough to watch one episode; short enough that a copied playlist expires quickly. */
export const SIGNED_SEGMENT_TTL_SECONDS = 4 * 60 * 60;

export type AuthorizedHlsContext =
  | { ok: true; episode: Episode; basePrefix: string }
  | { ok: false; response: NextResponse };

export function hlsNotFound(): NextResponse {
  return new NextResponse("HLS playlist not found.", { status: 404 });
}

export function hlsPlaylistResponse(playlist: string): NextResponse {
  return new NextResponse(playlist, {
    status: 200,
    headers: {
      "content-type": "application/vnd.apple.mpegurl",
      "cache-control": "private, no-store",
    },
  });
}

/** The controlled response for a delivery fault — a response the player can act on (`§4.2`). */
export function hlsDeliveryUnavailable(): NextResponse {
  return new NextResponse("Video delivery is temporarily unavailable.", {
    status: 503,
    headers: { "retry-after": "5", "cache-control": "private, no-store" },
  });
}

/**
 * Wraps a broker route body so no external failure leaks a raw 500 (`D1`, `§4.2`). A missing
 * object stays a 404; any other throw (an R2 5xx, a timeout, an unknown error) becomes a 503 the
 * player can retry against, logged once as `hls_upstream_error`.
 */
export async function withDeliveryFaultBoundary(
  context: { episodeId: string; rendition?: string },
  handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const startedAt = Date.now();

  try {
    return await handler();
  } catch (error) {
    const missing = error instanceof MediaError && error.code === "MEDIA_OBJECT_MISSING";

    logMediaEvent(missing ? "hls_missing" : "hls_upstream_error", {
      ...context,
      durationMs: Date.now() - startedAt,
      level: missing ? "warn" : "error",
      message: error instanceof Error ? error.message : String(error),
    });

    return missing ? hlsNotFound() : hlsDeliveryUnavailable();
  }
}

/**
 * The HLS lane's gate: the shared `authorizePlayback` verdict, mapped to the lane's responses and
 * events. The member/concurrency rule lives once, in `authorizePlayback`; this only adds the HLS
 * presentation (a 404 for a non-HLS episode, `hls_*` logging) and the storage prefix the broker
 * needs.
 */
export async function authorizeHlsEpisode(
  request: NextRequest,
  episodeId: string,
): Promise<AuthorizedHlsContext> {
  const auth = await authorizePlayback(request, episodeId, HLS_PROVIDERS);

  if (!auth.ok) {
    if (auth.reason === "missing") {
      logMediaEvent("hls_missing", { episodeId, level: "warn" });
      return { ok: false, response: hlsNotFound() };
    }

    logMediaEvent("hls_denied", { episodeId, level: "warn" });
    return { ok: false, response: playbackDenialResponse(auth.reason) };
  }

  const reference = auth.episode.videoReference as string;
  const basePrefix = reference.slice(0, reference.lastIndexOf("/"));

  return { ok: true, episode: auth.episode, basePrefix };
}
