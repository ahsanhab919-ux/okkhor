import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { revokeSession } from "@/src/modules/identity/application/auth-service";

import { resolveSecurityActor } from "../../security-actor";

export const runtime = "nodejs";

/**
 * Revokes one of the caller's own sessions (`security-settings-slice.md` §6.2). A session that is
 * unknown or owned by another member both return `AUTH_SESSION_NOT_FOUND` (404), so the endpoint
 * cannot be used to probe for foreign session ids.
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveSecurityActor(request);
    const { id } = await context.params;
    const session = await revokeSession({ id: actor.id }, id);

    return authJson({ session });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
