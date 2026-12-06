import { NextRequest, NextResponse } from "next/server";

import { SearchError } from "@/src/modules/search/domain/search-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function searchJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function searchErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "search",
    isDomainError: (candidate): candidate is SearchError => candidate instanceof SearchError,
    validationCode: "SEARCH_VALIDATION_FAILED",
    unknownCode: "SEARCH_UNKNOWN",
    unknownMessage: "Unexpected search service failure.",
  });
}
