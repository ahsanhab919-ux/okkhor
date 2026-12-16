import type { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { publishEpisode } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../../episode-actor";

export const runtime = "nodejs";

/**
 * The owner's direct publish. An episode owner (or an administrator) publishes once every required
 * field is present; an owner whose account holds for review is refused here and must clear the
 * administrator review queue instead.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveEpisodeActor(request);
    const { id } = await context.params;
    const episode = await publishEpisode(actor, id);

    return episodeJson({ episode });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
