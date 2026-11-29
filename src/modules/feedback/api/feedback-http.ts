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
