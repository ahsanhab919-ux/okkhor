import { NextRequest, NextResponse } from "next/server";

import { CommunicationsError } from "@/src/modules/communications/domain/announcement-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function communicationsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function communicationsErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "communications",
    isDomainError: (candidate): candidate is CommunicationsError =>
      candidate instanceof CommunicationsError,
    validationCode: "COMMUNICATIONS_VALIDATION_FAILED",
    unknownCode: "COMMUNICATIONS_UNKNOWN",
    unknownMessage: "Unexpected communications service failure.",
  });
}
