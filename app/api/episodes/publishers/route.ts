import { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { grantPublishingPermission } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../episode-actor";

export const runtime = "nodejs";

/** Grant explicit publishing permission to a user. Administrators only. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveEpisodeActor(request);
    const body = (await request.json()) as unknown;

    await grantPublishingPermission(actor, body);

    return episodeJson({ granted: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
