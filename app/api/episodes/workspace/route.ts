import { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { listEpisodes } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../episode-actor";

export const runtime = "nodejs";

/** The editorial workspace: every episode regardless of status. Staff only. */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveEpisodeActor(request);
    const episodes = await listEpisodes(actor);

    return episodeJson({ episodes });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
