import { NextRequest, NextResponse } from "next/server";

import { PaymentError } from "@/src/modules/payments/domain/payment-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function paymentJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function paymentErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "payments",
    isDomainError: (candidate): candidate is PaymentError => candidate instanceof PaymentError,
    validationCode: "PAYMENT_VALIDATION_FAILED",
    unknownCode: "PAYMENT_UNKNOWN",
    unknownMessage: "Unexpected payments service failure.",
  });
}
