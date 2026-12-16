import { NextRequest, NextResponse } from "next/server";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";
import { RateLimitError } from "@/src/modules/platform/application/api-rate-limit";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function analyticsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/**
 * The ingestion route also runs the general API throttle, so a `RateLimitError` (429) must map
 * through the same envelope as an `AnalyticsError` rather than falling into the unknown-500 branch.
 */
export function analyticsErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "analytics",
    isDomainError: (candidate): candidate is AnalyticsError | RateLimitError =>
      candidate instanceof AnalyticsError || candidate instanceof RateLimitError,
    validationCode: "ANALYTICS_VALIDATION_FAILED",
    unknownCode: "ANALYTICS_UNKNOWN",
    unknownMessage: "Unexpected analytics service failure.",
  });
}
