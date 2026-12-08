import type { NextRequest } from "next/server";

import { createHlsDeliverySigner } from "@/src/modules/media/application/hls-delivery";
import { rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

import {
  authorizeHlsEpisode,
  hlsNotFound,
  hlsPlaylistResponse,
  SIGNED_SEGMENT_TTL_SECONDS,
  withDeliveryFaultBoundary,
} from "../hls-broker";

export const runtime = "nodejs";

const VARIANT_PLAYLIST_KEY = /^([a-zA-Z0-9_-]+)\/index\.m3u8$/;

/**
 * The membership-checked master-playlist broker (`§4.2`): rewrites relative `<rendition>/index.m3u8`
 * entries to the app's gated variant route so each variant playlist can sign its own `.ts` segments.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string }> },
) {
  const { episodeId } = await context.params;

  return withDeliveryFaultBoundary({ episodeId }, async () => {
    const auth = await authorizeHlsEpisode(request, episodeId);

    if (!auth.ok) {
      return auth.response;
    }

    const store = getObjectStore();
    const master = await store.getObject(auth.episode.videoReference as string);

    if (!master) {
      return hlsNotFound();
    }

    const signDelivery = createHlsDeliverySigner(store, SIGNED_SEGMENT_TTL_SECONDS);
    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: new TextDecoder().decode(master.bytes),
      basePrefix: auth.basePrefix,
      sign: async (key) => {
        const relative = key.startsWith(`${auth.basePrefix}/`)
          ? key.slice(auth.basePrefix.length + 1)
          : key;
        const variantMatch = VARIANT_PLAYLIST_KEY.exec(relative);

        if (variantMatch) {
          return `/api/media/hls/${encodeURIComponent(episodeId)}/${encodeURIComponent(variantMatch[1])}/index.m3u8`;
        }

        return signDelivery(key);
      },
    });

    if (dropped.length > 0) {
      logMediaEvent("hls_playlist_partial", {
        episodeId,
        dropped: dropped.length,
        level: "warn",
      });
    }

    if (dropped.length > 0 && kept === 0) {
      throw new MediaError(
        "The master playlist had no signable URIs.",
        "MEDIA_DELIVERY_UNAVAILABLE",
        503,
      );
    }

    logMediaEvent("hls_served", { episodeId, dropped: dropped.length });

    return hlsPlaylistResponse(playlist);
  });
}
