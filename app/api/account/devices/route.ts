import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { listDevices } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../account-actor";

export const runtime = "nodejs";

/**
 * The member's own devices, newest-seen first, each with its type, name, first/last-seen and the
 * one in use marked (`isCurrent`). Masked IP only — no geolocation (`§4.4`, `§4.6`, `OD3`).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);
    const devices = await listDevices(actor.id, actor.deviceId);

    return authJson({ devices });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
