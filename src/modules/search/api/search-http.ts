import { NextRequest, NextResponse } from "next/server";

import { RateLimitError } from "@/src/modules/platform/application/api-rate-limit";
import { SearchError } from "@/src/modules/search/domain/search-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function searchJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/**
 * The search route also runs the general API throttle, so a `RateLimitError` (429) must map through
 * the same envelope as a `SearchError` rather than falling into the unknown-500 branch.
 */
export function searchErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "search",
    isDomainError: (candidate): candidate is SearchError | RateLimitError =>
      candidate instanceof SearchError || candidate instanceof RateLimitError,
    validationCode: "SEARCH_VALIDATION_FAILED",
    unknownCode: "SEARCH_UNKNOWN",
    unknownMessage: "Unexpected search service failure.",
  });
}
