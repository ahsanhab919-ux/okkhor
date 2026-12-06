import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { listDevices } from "@/src/modules/identity/application/device-service";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { countActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";

import { resolveMembershipActor } from "./membership-actor";

export const runtime = "nodejs";

/**
 * The signed-in member's access state, the plan catalog, the effective tier policy and current usage
 * (`§4.4`). Usage is joined here — device count from identity, active stream count from
 * playback-streams — so no module imports another (`module-boundaries §4`).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const [state, devices, streams] = await Promise.all([
      getMembershipState(actor.id),
      listDevices(actor.id),
      countActiveStreams({ id: actor.id, roles: [] }),
    ]);

    return membershipJson({
      state,
      plans: MEMBERSHIP_PLANS,
      tier: state.tier,
      policy: resolveTierPolicy(state.tier),
      renewalAt: state.renewalAt,
      usage: { devices: devices.length, streams },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return membershipErrorResponse(error, request);
  }
}
