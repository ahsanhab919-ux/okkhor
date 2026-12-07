import { NextRequest, NextResponse } from "next/server";

import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function episodeJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function episodeErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "episodes",
    isDomainError: (candidate): candidate is EpisodeError => candidate instanceof EpisodeError,
    validationCode: "EPISODE_VALIDATION_FAILED",
    unknownCode: "EPISODE_UNKNOWN",
    unknownMessage: "Unexpected episode service failure.",
  });
}
