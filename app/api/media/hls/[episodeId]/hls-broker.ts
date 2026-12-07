import { NextResponse, type NextRequest } from "next/server";

import { resolveViewerAccess } from "@/app/viewer-access";
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { HLS_VIDEO_PROVIDER } from "@/src/modules/media/application/hls-playlist";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";
import { hasActiveStreamForEpisode } from "@/src/modules/playback-streams/application/playback-stream-service";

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

export async function authorizeHlsEpisode(
  request: NextRequest,
  episodeId: string,
): Promise<AuthorizedHlsContext> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(episodeId);

  if (!episode || episode.videoProvider !== HLS_VIDEO_PROVIDER || !episode.videoReference) {
    logMediaEvent("hls_missing", { episodeId, level: "warn" });
    return { ok: false, response: hlsNotFound() };
  }

  const viewer = await resolveViewerAccess(request);

  if (!resolvePlaybackAccess(episode, viewer).allowed) {
    logMediaEvent("hls_denied", { episodeId, level: "warn" });
    return {
      ok: false,
      response: new NextResponse("An active membership is required to watch this episode.", {
        status: 403,
      }),
    };
  }

  // Paid delivery is bound to an admitted stream (`§4.5-2`, D5): a members-only playlist is served
  // only while the member holds an open, non-stale stream for this episode, so the tier's
  // concurrency cap cannot be bypassed by fetching a playlist directly. A free title is unaffected.
  if (episode.accessLevel === "members_only") {
    const admitted =
      viewer.userId !== undefined &&
      (await hasActiveStreamForEpisode(viewer.userId, episode.id));

    if (!admitted) {
      logMediaEvent("hls_denied", { episodeId, level: "warn" });
      return {
        ok: false,
        response: new NextResponse(
          "Open a playback stream before requesting this episode's playlist.",
          { status: 403 },
        ),
      };
    }
  }

  const basePrefix = episode.videoReference.slice(0, episode.videoReference.lastIndexOf("/"));

  return { ok: true, episode, basePrefix };
}
