import { NextRequest, NextResponse } from "next/server";

import { InstitutionalInquiryError } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-errors";
import { RateLimitError } from "@/src/modules/platform/application/api-rate-limit";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function institutionalInquiryJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/**
 * The public inquiry route also runs the general API throttle, so a `RateLimitError` (429) must map
 * through the same envelope as an `InstitutionalInquiryError` rather than the unknown-500 branch.
 */
export function institutionalInquiryErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "institutional-inquiry",
    isDomainError: (candidate): candidate is InstitutionalInquiryError | RateLimitError =>
      candidate instanceof InstitutionalInquiryError || candidate instanceof RateLimitError,
    validationCode: "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED",
    unknownCode: "INSTITUTIONAL_INQUIRY_UNKNOWN",
    unknownMessage: "Unexpected institutional inquiry failure.",
  });
}
