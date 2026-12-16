import type { NextRequest } from "next/server";

import { createHlsDeliverySigner } from "@/src/modules/media/application/hls-delivery";
import {
  inferRenditionHeight,
  parseHlsVariantHeights,
  rewriteHlsPlaylist,
} from "@/src/modules/media/application/hls-playlist";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

import {
  applyViewerBinding,
  authorizeHlsEpisode,
  hlsNotFound,
  hlsPlaylistResponse,
  SIGNED_SEGMENT_TTL_SECONDS,
  withDeliveryFaultBoundary,
} from "../../hls-broker";

export const runtime = "nodejs";

const SAFE_RENDITION = /^[a-zA-Z0-9_-]+$/;

/**
 * The membership-checked variant-playlist broker (`§4.2`): rewrites every relative `.ts` / `.m4s`
 * segment and `EXT-X-MAP` URI inside `<rendition>/index.m3u8` into short-lived signed R2 GET URLs.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string; rendition: string }> },
) {
  const { episodeId, rendition } = await context.params;

  if (!SAFE_RENDITION.test(rendition)) {
    return hlsNotFound();
  }

  return withDeliveryFaultBoundary({ episodeId, rendition }, async () => {
    const auth = await authorizeHlsEpisode(request, episodeId);

    if (!auth.ok) {
      return auth.response;
    }

    const store = getObjectStore();

    // Server-side quality gate (`M6`/`M7`): the master withholds any rendition taller than the
    // viewer's ceiling, but a client can still request a withheld rendition directly. Re-derive the
    // requested rendition's height from the master and refuse it here, so a direct request cannot
    // bypass the master's filter. An unmeasurable rendition fails open, mirroring `filterHlsVariants`.
    const master = await store.getObject(auth.episode.videoReference as string);

    if (master) {
      const heights = parseHlsVariantHeights(new TextDecoder().decode(master.bytes));
      const requestedHeight = heights.get(rendition) ?? inferRenditionHeight(rendition);

      if (requestedHeight !== undefined && requestedHeight > auth.maxHeight) {
        logMediaEvent("hls_denied", { episodeId, rendition, level: "warn" });
        return hlsNotFound();
      }
    }

    const renditionPrefix = `${auth.basePrefix}/${rendition}`;
    const variant = await store.getObject(`${renditionPrefix}/index.m3u8`);

    if (!variant) {
      return hlsNotFound();
    }

    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: new TextDecoder().decode(variant.bytes),
      basePrefix: renditionPrefix,
      sign: createHlsDeliverySigner(store, SIGNED_SEGMENT_TTL_SECONDS, auth.viewerBinding),
    });

    if (dropped.length > 0) {
      logMediaEvent("hls_playlist_partial", {
        episodeId,
        rendition,
        dropped: dropped.length,
        level: "warn",
      });
    }

    if (dropped.length > 0 && kept === 0) {
      throw new MediaError(
        "The variant playlist had no signable URIs.",
        "MEDIA_DELIVERY_UNAVAILABLE",
        503,
      );
    }

    logMediaEvent("hls_served", { episodeId, rendition, dropped: dropped.length });

    return applyViewerBinding(hlsPlaylistResponse(playlist), auth.viewerBinding);
  });
}
