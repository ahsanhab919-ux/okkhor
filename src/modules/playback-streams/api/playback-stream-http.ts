import { NextRequest, NextResponse } from "next/server";

import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function playbackStreamJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function playbackStreamErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "playback-streams",
    isDomainError: (candidate): candidate is PlaybackStreamError =>
      candidate instanceof PlaybackStreamError,
    validationCode: "PLAYBACK_STREAM_VALIDATION_FAILED",
    unknownCode: "PLAYBACK_STREAM_UNKNOWN",
    unknownMessage: "Unexpected playback service failure.",
  });
}
