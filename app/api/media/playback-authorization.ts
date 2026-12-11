import { NextResponse, type NextRequest } from "next/server";

import { resolveViewerAccess, type ResolvedViewerAccess } from "@/app/viewer-access";
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { hasActiveStreamForEpisode } from "@/src/modules/playback-streams/application/playback-stream-service";

/** Why the shared gate refused, so each lane can map it to its own response and log event. */
export type PlaybackDenialReason = "missing" | "membership_required" | "stream_required";

export type PlaybackAuthorization =
  | { ok: true; episode: Episode; viewer: ResolvedViewerAccess }
  | { ok: false; reason: PlaybackDenialReason };

/**
 * The playback gate every delivery lane shares (hybrid spec D7, design §6.5):
 *
 * 1. the episode must be published, on one of `providers`, and carry a reference — otherwise it is
 *    "missing" for this lane (a non-Stream episode asked of the Stream route, or vice versa);
 * 2. `resolvePlaybackAccess` must allow the viewer (`ADR-002`);
 * 3. a `members_only` title additionally requires an admitted, non-stale stream
 *    (`hasActiveStreamForEpisode`), so the tier's concurrency cap cannot be bypassed by hitting the
 *    route directly. A free title is unaffected.
 *
 * It returns a reason rather than a response so the HLS broker keeps its `hls_*` events and the
 * Stream route keeps its `stream_*` events without the rule itself being written twice.
 */
export async function authorizePlayback(
  request: NextRequest,
  episodeId: string,
  providers: readonly string[],
): Promise<PlaybackAuthorization> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(episodeId);

  if (
    !episode ||
    !episode.videoProvider ||
    !providers.includes(episode.videoProvider) ||
    !episode.videoReference
  ) {
    return { ok: false, reason: "missing" };
  }

  const viewer = await resolveViewerAccess(request);

  if (!resolvePlaybackAccess(episode, viewer).allowed) {
    return { ok: false, reason: "membership_required" };
  }

  if (episode.accessLevel === "members_only") {
    const admitted =
      viewer.userId !== undefined &&
      (await hasActiveStreamForEpisode(viewer.userId, episode.id));

    if (!admitted) {
      return { ok: false, reason: "stream_required" };
    }
  }

  return { ok: true, episode, viewer };
}

/** The 403 message for a denial reason, so both lanes word a denial the same way. */
export function playbackDenialMessage(reason: Exclude<PlaybackDenialReason, "missing">): string {
  return reason === "membership_required"
    ? "An active membership is required to watch this episode."
    : "Open a playback stream before requesting this episode.";
}

/** The 403 response for a denial reason, shared so the two lanes cannot word a denial differently. */
export function playbackDenialResponse(reason: Exclude<PlaybackDenialReason, "missing">): NextResponse {
  return new NextResponse(playbackDenialMessage(reason), { status: 403 });
}
