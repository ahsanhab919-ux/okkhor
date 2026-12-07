import { NextRequest, NextResponse } from "next/server";

import { LibraryError } from "@/src/modules/library/domain/library-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function libraryJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function libraryErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "library",
    isDomainError: (candidate): candidate is LibraryError => candidate instanceof LibraryError,
    validationCode: "LIBRARY_VALIDATION_FAILED",
    unknownCode: "LIBRARY_UNKNOWN",
    unknownMessage: "Unexpected library service failure.",
  });
}
