import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { payoutErrorResponse, payoutJson } from "@/src/modules/payouts/api/payout-http";
import { decidePayout } from "@/src/modules/payouts/application/payout-service";

import { resolvePayoutActor } from "../payout-actor";

export const runtime = "nodejs";

/**
 * Applies an administrator's decision to an existing payout request: approve it, mark it paid, or
 * reject it. The request id travels in the path; the decision in the body.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolvePayoutActor(request);
    const { id } = await context.params;
    const body = await request.json();
    const payoutRequest = await decidePayout(actor, { ...body, id });

    return payoutJson({ request: payoutRequest });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return payoutErrorResponse(error, request);
  }
}
