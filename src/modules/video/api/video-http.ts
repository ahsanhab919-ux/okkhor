import { NextRequest, NextResponse } from "next/server";

import { VideoError } from "@/src/modules/video/domain/video-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function videoJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function videoErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "video",
    isDomainError: (candidate): candidate is VideoError => candidate instanceof VideoError,
    validationCode: "VIDEO_VALIDATION_FAILED",
    unknownCode: "VIDEO_UNKNOWN",
    unknownMessage: "Unexpected video service failure.",
  });
}
