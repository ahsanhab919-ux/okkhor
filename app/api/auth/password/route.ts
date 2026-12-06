import type { NextRequest } from "next/server";

import { authErrorResponse, authJson, getClientIdentifier } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { changePassword } from "@/src/modules/identity/application/auth-service";

import { resolveSecurityActor } from "../security-actor";
import { notifyPasswordChanged } from "@/app/api/security/notify-producers";

export const runtime = "nodejs";

/**
 * The owner-only password change (`security-settings-slice.md` §6.3). The body carries the current
 * password and a new one that must satisfy the password policy; a wrong current password returns
 * `AUTH_PASSWORD_MISMATCH` (400) and changes nothing. On success, every session except the caller's
 * current one is revoked, so a password change signs other devices out.
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveSecurityActor(request);
    await enforceAuthRateLimit("passwordChange", `${actor.id}:${getClientIdentifier(request)}`);
    const body = await request.json();
    const result = await changePassword({ id: actor.id }, actor.sessionId, body);

    await notifyPasswordChanged(actor.id);

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
