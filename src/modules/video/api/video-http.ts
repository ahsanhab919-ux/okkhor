import { NextResponse } from "next/server";

import { VideoError } from "@/src/modules/video/domain/video-errors";

export function videoJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function videoErrorResponse(error: unknown) {
  if (error instanceof VideoError) {
    return videoJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  return videoJson(
    {
      error: {
        code: "VIDEO_UNKNOWN",
        message: "Unexpected video service failure.",
      },
    },
    { status: 500 },
  );
}
