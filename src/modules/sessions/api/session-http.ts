import { NextRequest, NextResponse } from "next/server";

import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function sessionJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function sessionErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "sessions",
    isDomainError: (candidate): candidate is SessionError => candidate instanceof SessionError,
    validationCode: "SESSION_VALIDATION_FAILED",
    unknownCode: "SESSION_UNKNOWN",
    unknownMessage: "Unexpected sessions service failure.",
  });
}
