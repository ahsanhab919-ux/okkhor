import type { NextRequest } from "next/server";

import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";
import type { VerificationActor } from "@/src/modules/verification/domain/verification-types";

/**
 * Composition-root helper: resolve the acting user across owner and access cookies through the
 * identity module's public surface. Throws an `AuthError` (401) when unauthenticated.
 */
export async function resolveVerificationActor(request: NextRequest): Promise<VerificationActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
