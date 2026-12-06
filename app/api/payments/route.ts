import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { paymentErrorResponse, paymentJson } from "@/src/modules/payments/api/payment-http";
import {
  recordRevenueEntry,
  setRevenueEntryStatus,
} from "@/src/modules/payments/application/payment-service";

import { resolvePaymentActor } from "./payment-actor";

export const runtime = "nodejs";

/**
 * Records a new revenue entry. Administrator-only; the entry is stamped with the caller's id as its
 * recorder and starts as pending (`payments-slice.md` §6).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolvePaymentActor(request);
    const body = await request.json();
    const entry = await recordRevenueEntry(actor, body);

    return paymentJson({ entry }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return paymentErrorResponse(error, request);
  }
}

/**
 * Advances an entry's status (pending ↔ settled). Administrator-only
 * (`payments-slice.md` §6).
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolvePaymentActor(request);
    const body = await request.json();
    const entry = await setRevenueEntryStatus(actor, body);

    return paymentJson({ entry });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return paymentErrorResponse(error, request);
  }
}
