import { NextRequest, NextResponse } from "next/server";

import { MediaError } from "@/src/modules/media/domain/media-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function mediaJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function mediaErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "media",
    isDomainError: (candidate): candidate is MediaError => candidate instanceof MediaError,
    validationCode: "MEDIA_VALIDATION_FAILED",
    unknownCode: "MEDIA_UNKNOWN",
    unknownMessage: "Unexpected media service failure.",
  });
}
