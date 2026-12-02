import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";

import { resolveMembershipActor } from "./membership-actor";

export const runtime = "nodejs";

/** The signed-in member's access state plus the plan catalog the billing surface offers. */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const state = await getMembershipState(actor.id);

    return membershipJson({ state, plans: MEMBERSHIP_PLANS });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return membershipErrorResponse(error);
  }
}
