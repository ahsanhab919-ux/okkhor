import { NextRequest, NextResponse } from "next/server";

import { PayoutError } from "@/src/modules/payouts/domain/payout-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function payoutJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function payoutErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "payouts",
    isDomainError: (candidate): candidate is PayoutError => candidate instanceof PayoutError,
    validationCode: "PAYOUT_VALIDATION_FAILED",
    unknownCode: "PAYOUT_UNKNOWN",
    unknownMessage: "Unexpected payouts service failure.",
  });
}
