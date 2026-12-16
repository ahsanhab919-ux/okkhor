import type { NextRequest } from "next/server";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import {
  getPublishedEpisode,
  listEpisodeIdsByResearchItemId,
} from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  watchProgressErrorResponse,
  watchProgressJson,
} from "@/src/modules/watch-progress/api/watch-progress-http";
import {
  clearWatchProgress,
  parseRecordWatchProgressInput,
  parseRemoveWatchProgressQuery,
  recordWatchProgress,
  removeWatchProgress,
} from "@/src/modules/watch-progress/application/watch-progress-service";
import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";

import { resolveWatchProgressActor } from "../watch-progress-actor";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveWatchProgressActor(request);
    const body = await request.json();
    const input = parseRecordWatchProgressInput(body);

    // The published check is a composition-root concern: only a published episode may receive
    // telemetry, so a draft or unknown id is never reachable through this write.
    try {
      await getPublishedEpisode(input.episodeId);
    } catch (error) {
      if (error instanceof EpisodeError) {
        throw new WatchProgressError(
          "The episode was not found.",
          "WATCH_PROGRESS_EPISODE_NOT_FOUND",
          404,
        );
      }

      throw error;
    }

    const progress = await recordWatchProgress(actor, input);

    return watchProgressJson({ progress }, { status: 200 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return watchProgressErrorResponse(error, request);
  }
}

/**
 * Removes the acting member's watch history. Two forms, selected by one rule: `?itemId=<id>` removes
 * that one title's history — validated, target-checked, then resolved to the item's episode ids —
 * while the complete absence of `itemId` clears everything. A present-but-blank `itemId=` is a
 * **400**, never a silent clear-all; that is the destructive-mistake guard, and it deliberately
 * departs from the public search routes' "blank means absent" convention, where absent harmlessly
 * means "no filter".
 *
 * Session-gated, not subscription-gated: this is a member managing their own record, the rail it
 * feeds is auth-scoped, and a lapsed member must still be able to clear their own data. Removal is a
 * hard delete — no tombstone, no audit trail of the removal itself.
 */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveWatchProgressActor(request);
    const params = request.nextUrl.searchParams;

    if (!params.has("itemId")) {
      const removed = await clearWatchProgress(actor);

      return watchProgressJson(
        { removed },
        { status: 200, headers: { "cache-control": "no-store" } },
      );
    }

    const { itemId } = parseRemoveWatchProgressQuery({ itemId: params.get("itemId") ?? "" });

    // The published check is a composition-root concern: only a published item can have history to
    // remove, so a draft or unknown id is never reachable through this delete. Mirrors the library
    // POST's `LIBRARY_ITEM_NOT_FOUND`.
    const published = await getPublishedItemsByIds([itemId]);

    if (published.length === 0) {
      throw new WatchProgressError(
        "The research item was not found.",
        "WATCH_PROGRESS_ITEM_NOT_FOUND",
        404,
      );
    }

    const episodeIds = await listEpisodeIdsByResearchItemId(itemId);
    const removed = await removeWatchProgress(actor, { episodeIds });

    return watchProgressJson(
      { removed },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return watchProgressErrorResponse(error, request);
  }
}
