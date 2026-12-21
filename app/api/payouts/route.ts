import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { payoutErrorResponse, payoutJson } from "@/src/modules/payouts/api/payout-http";
import { listPayoutRequests, requestPayout } from "@/src/modules/payouts/application/payout-service";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

import { resolvePayoutActor } from "./payout-actor";

export const runtime = "nodejs";

/**
 * Lists the payout requests visible to the caller, newest-first and capped at a page size: an
 * administrator sees the whole queue, a scholar sees only their own.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolvePayoutActor(request);
    const limitParam = request.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
    const requests = await listPayoutRequests(actor, { limit });

    return payoutJson({ requests });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return payoutErrorResponse(error, request);
  }
}

/**
 * Opens a new payout request for the caller. A scholar requests their own withdrawal; it starts as
 * `requested`.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolvePayoutActor(request);
    const limited = await enforceApiRateLimitResponse("payoutRequest", actor.id);
    if (limited) return limited;
    const body = await request.json();
    const payoutRequest = await requestPayout(actor, body);

    return payoutJson({ request: payoutRequest }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return payoutErrorResponse(error, request);
  }
}
