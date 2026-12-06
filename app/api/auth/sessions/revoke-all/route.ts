import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { revokeAllOtherDevices } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../../../account/account-actor";

export const runtime = "nodejs";

/**
 * Signs out every device **except** the one making the call (`§4.4`). The current device is resolved
 * from the device cookie, so the member is never ejected from the browser they pressed the button in.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);
    const result = await revokeAllOtherDevices({ id: actor.id }, actor.deviceId);

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
