import type { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { getPublishedEpisode, updateEpisode } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../episode-actor";

export const runtime = "nodejs";

/** The public detail: a published episode only, no sign-in required. */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const episode = await getPublishedEpisode(id);

    return episodeJson({ episode });
  } catch (error) {
    return episodeErrorResponse(error);
  }
}

/** A staff edit of a draft. Authenticated staff only. */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveEpisodeActor(request);
    const { id } = await context.params;
    const body = await request.json();
    const episode = await updateEpisode(actor, id, body);

    return episodeJson({ episode });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return episodeErrorResponse(error);
  }
}
