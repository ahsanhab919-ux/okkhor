import type { EpisodeActor, ResolvedEpisodeVideo } from "@/src/modules/episodes/domain/episode-types";
import { HLS_VIDEO_PROVIDER } from "@/src/modules/media/application/hls-playlist";
import {
  resolveEpisodeVideoReference,
  resolveLinkableAsset,
} from "@/src/modules/media/application/media-service";

/**
 * Composition-root helper (lives in `app/**`): it owns the ordering of the media-asset resolution
 * versus the episode write, the same parent-then-child sequencing `summarize-on-submit.ts` uses for
 * content. The episodes module never imports media, and media never imports episodes; they meet only
 * here, per `ADR-001` and module-boundaries §6 rule 4.
 *
 * A client's only video input is `videoAssetId`. This helper resolves that asset through media's
 * ownership gate — an administrator reaches any asset, everyone else only the assets whose owning
 * batch they own — so a scholar can never link another scholar's video to their episode. The
 * server-derived provider and delivery reference are then handed to the episode service as a
 * `ResolvedEpisodeVideo`, so no client-supplied provider or free-text reference can enter the store.
 */
function readVideoAssetId(body: unknown): string | undefined {
  if (!body || typeof body !== "object") {
    return undefined;
  }

  const value = (body as Record<string, unknown>).videoAssetId;

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * Resolves the client's optional `videoAssetId` into an ownership-checked, server-derived video
 * link, or `undefined` when the payload names no asset. Throws a `MediaError` (403 for a foreign
 * asset, 404 for an unknown one, 409 for an unfinished upload) when the link cannot be validated.
 */
export async function resolveEpisodeVideoOnWrite(
  actor: EpisodeActor,
  body: unknown,
): Promise<ResolvedEpisodeVideo | undefined> {
  const videoAssetId = readVideoAssetId(body);

  if (!videoAssetId) {
    return undefined;
  }

  const asset = await resolveLinkableAsset(actor, videoAssetId, "video");

  return {
    videoAssetId: asset.id,
    videoProvider: HLS_VIDEO_PROVIDER,
    videoReference: resolveEpisodeVideoReference(asset),
  };
}
