import { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { createEpisode, listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { mediaErrorResponse } from "@/src/modules/media/api/media-http";
import { MediaError } from "@/src/modules/media/domain/media-errors";

import { resolveEpisodeActor } from "./episode-actor";
import { resolveEpisodeVideoOnWrite } from "./resolve-video-on-write";

export const runtime = "nodejs";

/** The public catalog: published episodes only, no sign-in required. */
export async function GET(request: NextRequest) {
  try {
    const limitParam = request.nextUrl.searchParams.get("limit");
    const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
    const result = await listPublishedEpisodes({ limit, cursor });

    return episodeJson(result);
  } catch (error) {
    return episodeErrorResponse(error, request);
  }
}

/** Staff create a draft (or submit for review). Authenticated staff only. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveEpisodeActor(request);
    const body = await request.json();
    const video = await resolveEpisodeVideoOnWrite(actor, body);
    const episode = await createEpisode(actor, body, video);

    return episodeJson({ episode }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    if (error instanceof MediaError) {
      return mediaErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
