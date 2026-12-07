import { NextRequest, NextResponse } from "next/server";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function analyticsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function analyticsErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "analytics",
    isDomainError: (candidate): candidate is AnalyticsError => candidate instanceof AnalyticsError,
    validationCode: "ANALYTICS_VALIDATION_FAILED",
    unknownCode: "ANALYTICS_UNKNOWN",
    unknownMessage: "Unexpected analytics service failure.",
  });
}
