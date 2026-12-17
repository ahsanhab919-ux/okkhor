import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE, OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Composition-root helper: resolve the staff actor for the notification-suppression admin surface.
 * Throws `AUTH_UNAUTHORIZED` (401) when unauthenticated and `AUTH_FORBIDDEN` (403) unless the actor
 * holds `communications` — the same scope that owns the broadcast center (`notifications-slice.md`
 * §6.7, §7). Application-layer authorization is authoritative (ADR-011), so the check lives here
 * rather than in the edge, exactly as `/api/metrics` gates on `analytics-viewer`.
 *
 * The owner signs in on its own cookie class (`okkhor_owner_access`), so that cookie is read too —
 * and first, so an owner who also holds a member session is judged by the staff claims that grant
 * `communications` implicitly.
 */
export async function resolveNotificationAdmin(request: NextRequest) {
  const accessToken =
    request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value ??
    request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  if (!hasScope(session.claims, "communications")) {
    throw new AuthError("Communications access is required.", "AUTH_FORBIDDEN", 403);
  }

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
