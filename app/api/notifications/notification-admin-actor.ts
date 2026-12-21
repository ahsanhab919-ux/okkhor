import type { NextRequest } from "next/server";

import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Composition-root helper: resolve the staff actor for the notification-suppression admin surface.
 * Throws `AUTH_UNAUTHORIZED` (401) when unauthenticated and `AUTH_FORBIDDEN` (403) unless the actor
 * holds `communications` — the same scope that owns the broadcast center (`notifications-slice.md`
 * §6.7, §7). Application-layer authorization is authoritative (ADR-011), so the check lives here
 * rather than in the edge, exactly as `/api/metrics` gates on `analytics-viewer`.
 */
export async function resolveNotificationAdmin(request: NextRequest) {
  const session = await resolveStaffRequestSession(request);

  if (!hasScope(session.claims, "communications")) {
    throw new AuthError("Communications access is required.", "AUTH_FORBIDDEN", 403);
  }

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
