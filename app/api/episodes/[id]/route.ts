import type { NextRequest } from "next/server";

import { resolveViewerAccess } from "@/app/viewer-access";
import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { getPublishedEpisodeForViewer, updateEpisode } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../episode-actor";

export const runtime = "nodejs";

/**
 * The public detail: a published episode only. The response carries the viewer-resolved `locked`
 * flag, and the video fields are stripped whenever the viewer may not watch (`ADR-002`), so a
 * members-only episode never leaks its `videoReference` to a non-member.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const viewer = await resolveViewerAccess(request);
    const { episode, playback } = await getPublishedEpisodeForViewer(id, viewer);

    return episodeJson({ episode, locked: !playback.allowed });
  } catch (error) {
    return episodeErrorResponse(error, request);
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
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
