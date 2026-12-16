import type { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import {
  getPublishingPreference,
  setPublishingPreference,
} from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../../episode-actor";

export const runtime = "nodejs";

/**
 * Read an author's "hold for review" preference. An author reads their own; an administrator reads
 * any. Absence of a row means the default — self-publish (`holdForReview: false`).
 */
export async function GET(request: NextRequest, context: { params: Promise<{ authorId: string }> }) {
  try {
    const actor = await resolveEpisodeActor(request);
    const { authorId } = await context.params;
    const preference = await getPublishingPreference(actor, authorId);

    return episodeJson({ preference });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}

/**
 * Set an author's "hold for review" preference. Administrators only; this is the control that gives
 * a specific scholar manual review before publication.
 */
export async function PUT(request: NextRequest, context: { params: Promise<{ authorId: string }> }) {
  try {
    const actor = await resolveEpisodeActor(request);
    const { authorId } = await context.params;
    const body = (await request.json()) as unknown;
    const preference = await setPublishingPreference(actor, authorId, body);

    return episodeJson({ preference });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
