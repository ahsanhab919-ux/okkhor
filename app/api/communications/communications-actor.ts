import type { NextRequest } from "next/server";

import type { AnnouncementActor } from "@/src/modules/communications/domain/announcement-types";
import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";

/**
 * Composition-root helper: resolve the acting administrator across owner and access cookies through
 * the identity module's public surface. Throws an `AuthError` (401) when unauthenticated. The
 * `admin` rule itself is enforced by the communications service (`broadcast-center-slice.md` §7).
 */
export async function resolveCommunicationsActor(request: NextRequest): Promise<AnnouncementActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
