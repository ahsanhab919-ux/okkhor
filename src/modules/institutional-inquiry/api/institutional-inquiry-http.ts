import { NextRequest, NextResponse } from "next/server";

import { InstitutionalInquiryError } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function institutionalInquiryJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function institutionalInquiryErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "institutional-inquiry",
    isDomainError: (candidate): candidate is InstitutionalInquiryError =>
      candidate instanceof InstitutionalInquiryError,
    validationCode: "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED",
    unknownCode: "INSTITUTIONAL_INQUIRY_UNKNOWN",
    unknownMessage: "Unexpected institutional inquiry failure.",
  });
}
