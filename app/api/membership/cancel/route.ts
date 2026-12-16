import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  membershipErrorResponse,
  membershipJson,
} from "@/src/modules/membership/api/membership-http";
import { setMembershipCancellation } from "@/src/modules/membership/application/membership-service";

import { resolveMembershipActor } from "../membership-actor";

export const runtime = "nodejs";

/**
 * Cancels the caller's own membership at the end of the current window. Member-scoped: the actor is
 * the signed-in member, so no id comes from the body and no admin scope is required. The member
 * keeps the window they paid for; the membership simply does not renew.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const state = await setMembershipCancellation(actor, true);

    return membershipJson({ state });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return membershipErrorResponse(error, request);
  }
}

/** Clears a pending cancellation — "Resume membership". Idempotent when none is pending. */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const state = await setMembershipCancellation(actor, false);

    return membershipJson({ state });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return membershipErrorResponse(error, request);
  }
}
