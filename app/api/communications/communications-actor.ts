import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE, OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AnnouncementActor } from "@/src/modules/communications/domain/announcement-types";

/**
 * Composition-root helper: resolve the acting administrator through the identity module's public
 * surface. Throws an `AuthError` (401) when unauthenticated. The `admin` rule itself is enforced by
 * the communications service (`broadcast-center-slice.md` §7).
 *
 * The owner signs in on its own cookie class (`okkhor_owner_access`), so that cookie is read too —
 * and first, so an owner who also holds a member session is judged by the staff claims that grant
 * `communications` implicitly. Reading only `okkhor_access` refuses the owner at the cookie read,
 * before the scope check can run.
 */
export async function resolveCommunicationsActor(request: NextRequest): Promise<AnnouncementActor> {
  const accessToken =
    request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value ??
    request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
