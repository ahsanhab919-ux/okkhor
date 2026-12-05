import { NextResponse } from "next/server";

import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";

export function episodeJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function episodeErrorResponse(error: unknown) {
  if (error instanceof EpisodeError) {
    return episodeJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return episodeJson(
      {
        error: {
          code: "EPISODE_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return episodeJson(
    {
      error: {
        code: "EPISODE_UNKNOWN",
        message: "Unexpected episode service failure.",
      },
    },
    { status: 500 },
  );
}
