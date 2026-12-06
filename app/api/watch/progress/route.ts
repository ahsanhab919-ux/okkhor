import type { NextRequest } from "next/server";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  watchProgressErrorResponse,
  watchProgressJson,
} from "@/src/modules/watch-progress/api/watch-progress-http";
import {
  parseRecordWatchProgressInput,
  recordWatchProgress,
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
