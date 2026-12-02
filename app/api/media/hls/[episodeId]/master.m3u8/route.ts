import { NextResponse, type NextRequest } from "next/server";

import { resolveViewerAccess } from "@/app/viewer-access";
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { HLS_VIDEO_PROVIDER, rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

export const runtime = "nodejs";

/** Long enough to watch one episode; short enough that a copied playlist expires quickly. */
const SIGNED_SEGMENT_TTL_SECONDS = 4 * 60 * 60;

function notFound() {
  return new NextResponse("HLS playlist not found.", { status: 404 });
}

/**
 * The membership-checked playlist broker (`§4.2`): only a published HLS episode is served, only to
 * a viewer the access decision allows, and the stored master playlist is rewritten so its variant
 * URIs become short-lived signed R2 GET URLs. Segment bytes still serve from the CDN edge.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string }> },
) {
  const { episodeId } = await context.params;
  const episode = await getEpisodeRepository().getPublishedEpisodeById(episodeId);

  if (!episode || episode.videoProvider !== HLS_VIDEO_PROVIDER || !episode.videoReference) {
    return notFound();
  }

  const viewer = await resolveViewerAccess(request);

  if (!resolvePlaybackAccess(episode, viewer).allowed) {
    return new NextResponse("An active membership is required to watch this episode.", { status: 403 });
  }

  const store = getObjectStore();
  const master = await store.getObject(episode.videoReference);

  if (!master) {
    return notFound();
  }

  const basePrefix = episode.videoReference.slice(0, episode.videoReference.lastIndexOf("/"));
  const playlist = await rewriteHlsPlaylist({
    playlist: new TextDecoder().decode(master.bytes),
    basePrefix,
    sign: async (key) => (await store.presignGet(key, SIGNED_SEGMENT_TTL_SECONDS)).url,
  });

  return new NextResponse(playlist, {
    status: 200,
    headers: {
      "content-type": "application/vnd.apple.mpegurl",
      "cache-control": "private, no-store",
    },
  });
}
