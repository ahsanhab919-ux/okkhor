import { NextRequest, NextResponse } from "next/server";

import { FeedbackError } from "@/src/modules/feedback/domain/feedback-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function feedbackJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function feedbackErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "feedback",
    isDomainError: (candidate): candidate is FeedbackError => candidate instanceof FeedbackError,
    validationCode: "FEEDBACK_VALIDATION_FAILED",
    unknownCode: "FEEDBACK_UNKNOWN",
    unknownMessage: "Unexpected feedback service failure.",
  });
}
