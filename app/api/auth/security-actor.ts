import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

/**
 * Composition-root helper: resolves the acting member and the session they are using from the
 * access-token cookie, throwing `AUTH_UNAUTHORIZED` (401) when absent. The edge middleware only
 * checks authentication, so the owner scope is applied by the endpoint that needs it
 * (`security-settings-slice.md` §7).
 */
export async function resolveSecurityActor(
  request: NextRequest,
): Promise<{ id: string; sessionId: string }> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return { id: session.user.id, sessionId: session.sessionId };
}
