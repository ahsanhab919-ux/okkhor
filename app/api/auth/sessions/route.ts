import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";

import { resolveSecurityActor } from "../security-actor";

export const runtime = "nodejs";

/**
 * The caller's own active sessions, newest first, each flagged with whether it is the one they are
 * using now (`security-settings-slice.md` §6.1). Owner-scoped: the response never carries the
 * refresh-token hash and never includes another member's session.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveSecurityActor(request);
    const sessions = await listActiveSessions({ id: actor.id }, actor.sessionId);

    return authJson({ sessions });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
