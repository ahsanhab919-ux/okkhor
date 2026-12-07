import { NextRequest, NextResponse } from "next/server";

import { VerificationError } from "@/src/modules/verification/domain/verification-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function verificationJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function verificationErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "verification",
    isDomainError: (candidate): candidate is VerificationError =>
      candidate instanceof VerificationError,
    validationCode: "VERIFICATION_VALIDATION_FAILED",
    unknownCode: "VERIFICATION_UNKNOWN",
    unknownMessage: "Unexpected verification service failure.",
  });
}
