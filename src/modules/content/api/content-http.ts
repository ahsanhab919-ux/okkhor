import { NextRequest, NextResponse } from "next/server";

import { ContentError } from "@/src/modules/content/domain/content-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function contentJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function contentErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "content",
    isDomainError: (candidate): candidate is ContentError => candidate instanceof ContentError,
    validationCode: "CONTENT_VALIDATION_FAILED",
    unknownCode: "CONTENT_UNKNOWN",
    unknownMessage: "Unexpected content service failure.",
  });
}
