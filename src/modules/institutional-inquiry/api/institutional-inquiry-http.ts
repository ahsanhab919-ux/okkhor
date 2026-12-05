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
