import { NextResponse } from "next/server";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";

export function analyticsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function analyticsErrorResponse(error: unknown) {
  if (error instanceof AnalyticsError) {
    return analyticsJson(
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
    return analyticsJson(
      {
        error: {
          code: "ANALYTICS_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return analyticsJson(
    {
      error: {
        code: "ANALYTICS_UNKNOWN",
        message: "Unexpected analytics service failure.",
      },
    },
    { status: 500 },
  );
}
