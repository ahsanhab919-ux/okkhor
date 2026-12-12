import { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { listEpisodesForReview } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../episode-actor";

export const runtime = "nodejs";

/** The review queue: administrators only. */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveEpisodeActor(request);
    const status = request.nextUrl.searchParams.get("status") ?? undefined;
    const episodes = await listEpisodesForReview(actor, status);

    return episodeJson({ episodes });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
