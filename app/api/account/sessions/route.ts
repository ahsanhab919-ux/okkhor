import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import {
  listActiveSessions,
  listSessionHistory,
} from "@/src/modules/identity/application/auth-service";
import { listDevices } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../account-actor";

export const runtime = "nodejs";

/**
 * The member's sessions (`§4.4`). Default: active sessions, newest first. `?history=1`: the fuller
 * login/activity list (created, device name, outcome) — the device name is joined here from the
 * device list so `identity` keeps no naming policy.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);

    if (new URL(request.url).searchParams.get("history") === "1") {
      const [history, devices] = await Promise.all([
        listSessionHistory({ id: actor.id }),
        listDevices(actor.id, actor.deviceId),
      ]);
      const nameById = new Map(devices.map((device) => [device.id, device.name]));

      return authJson({
        history: history.map((entry) => ({
          ...entry,
          deviceName: entry.deviceId ? nameById.get(entry.deviceId) : undefined,
        })),
      });
    }

    const sessions = await listActiveSessions({ id: actor.id }, actor.sessionId);

    return authJson({ sessions });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
