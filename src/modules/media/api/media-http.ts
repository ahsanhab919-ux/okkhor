import { NextResponse } from "next/server";

import { MediaError } from "@/src/modules/media/domain/media-errors";

export function mediaJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function mediaErrorResponse(error: unknown) {
  if (error instanceof MediaError) {
    return mediaJson(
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
    return mediaJson(
      {
        error: {
          code: "MEDIA_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return mediaJson(
    {
      error: {
        code: "MEDIA_UNKNOWN",
        message: "Unexpected media service failure.",
      },
    },
    { status: 500 },
  );
}
