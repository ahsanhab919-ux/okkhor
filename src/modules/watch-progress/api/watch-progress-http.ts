import { NextRequest, NextResponse } from "next/server";

import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function watchProgressJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function watchProgressErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "watch-progress",
    isDomainError: (candidate): candidate is WatchProgressError =>
      candidate instanceof WatchProgressError,
    validationCode: "WATCH_PROGRESS_VALIDATION_FAILED",
    unknownCode: "WATCH_PROGRESS_UNKNOWN",
    unknownMessage: "Unexpected watch progress service failure.",
  });
}
