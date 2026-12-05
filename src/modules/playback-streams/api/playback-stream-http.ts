import { NextResponse } from "next/server";

import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";

export function playbackStreamJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function playbackStreamErrorResponse(error: unknown) {
  if (error instanceof PlaybackStreamError) {
    return playbackStreamJson(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return playbackStreamJson(
      { error: { code: "PLAYBACK_STREAM_VALIDATION_FAILED", message: "Request body must be valid JSON." } },
      { status: 400 },
    );
  }

  return playbackStreamJson(
    { error: { code: "PLAYBACK_STREAM_UNKNOWN", message: "Unexpected playback service failure." } },
    { status: 500 },
  );
}
