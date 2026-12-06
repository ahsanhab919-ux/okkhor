import { NextRequest, NextResponse } from "next/server";

import { SummarizationError } from "@/src/modules/summarization/domain/summarization-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function summarizationJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function summarizationErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "summarization",
    isDomainError: (candidate): candidate is SummarizationError =>
      candidate instanceof SummarizationError,
    unknownCode: "AI_UNKNOWN",
    unknownMessage: "Unexpected summarization service failure.",
  });
}
