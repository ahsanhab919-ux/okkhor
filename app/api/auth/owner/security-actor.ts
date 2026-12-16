import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyAccessToken } from "@/src/modules/identity/domain/auth-jwt";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * Composition-root helper for the owner console routes: reads the owner access-token cookie,
 * verifies it, and refuses anything that is not a live **owner** staff session. The audience check
 * is what makes the separate owner cookie a real boundary: a member cookie under this name resolves
 * to a token whose `aud` is not `staff`, and an admin's is not `owner` — both are `AUTH_FORBIDDEN`.
 */
export async function resolveOwnerActor(
  request: NextRequest,
): Promise<{ actor: AccessClaims; sessionId: string }> {
  const accessToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Owner access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const claims = await verifyAccessToken(accessToken);

  if (claims.aud !== "staff" || claims.staffTier !== "owner") {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return { actor: claims, sessionId: session.sessionId };
}
