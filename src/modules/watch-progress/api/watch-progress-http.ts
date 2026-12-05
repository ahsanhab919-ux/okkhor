import { NextResponse } from "next/server";

import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";

export function watchProgressJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function watchProgressErrorResponse(error: unknown) {
  if (error instanceof WatchProgressError) {
    return watchProgressJson(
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
    return watchProgressJson(
      {
        error: {
          code: "WATCH_PROGRESS_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return watchProgressJson(
    {
      error: {
        code: "WATCH_PROGRESS_UNKNOWN",
        message: "Unexpected watch progress service failure.",
      },
    },
    { status: 500 },
  );
}
