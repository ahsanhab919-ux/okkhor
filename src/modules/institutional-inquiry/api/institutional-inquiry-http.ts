import { NextResponse } from "next/server";

import { InstitutionalInquiryError } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-errors";

export function institutionalInquiryJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function institutionalInquiryErrorResponse(error: unknown) {
  if (error instanceof InstitutionalInquiryError) {
    return institutionalInquiryJson(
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
    return institutionalInquiryJson(
      {
        error: {
          code: "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return institutionalInquiryJson(
    {
      error: {
        code: "INSTITUTIONAL_INQUIRY_UNKNOWN",
        message: "Unexpected institutional inquiry failure.",
      },
    },
    { status: 500 },
  );
}
