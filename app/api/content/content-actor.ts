import type { NextRequest } from "next/server";

import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

/**
 * Composition-root helper: resolve the acting user from the access-token cookie through the
 * identity module's public surface. Throws an `AuthError` (401) when unauthenticated. Shared by the
 * authoring routes and the reviewer routes under `app/api/content/**`.
 */
export async function resolveContentActor(request: NextRequest): Promise<ContentAuthor> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
