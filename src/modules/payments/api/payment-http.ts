import { NextResponse } from "next/server";

import { PaymentError } from "@/src/modules/payments/domain/payment-errors";

export function paymentJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function paymentErrorResponse(error: unknown) {
  if (error instanceof PaymentError) {
    return paymentJson(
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
    return paymentJson(
      {
        error: {
          code: "PAYMENT_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return paymentJson(
    {
      error: {
        code: "PAYMENT_UNKNOWN",
        message: "Unexpected payments service failure.",
      },
    },
    { status: 500 },
  );
}
