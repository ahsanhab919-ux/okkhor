import { NextResponse } from "next/server";

import { FeedbackError } from "@/src/modules/feedback/domain/feedback-errors";

export function feedbackJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function feedbackErrorResponse(error: unknown) {
  if (error instanceof FeedbackError) {
    return feedbackJson(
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
    return feedbackJson(
      {
        error: {
          code: "FEEDBACK_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return feedbackJson(
    {
      error: {
        code: "FEEDBACK_UNKNOWN",
        message: "Unexpected feedback service failure.",
      },
    },
    { status: 500 },
  );
}
