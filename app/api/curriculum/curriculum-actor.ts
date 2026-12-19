import type { NextRequest } from "next/server";

import type { CurriculumActor } from "@/src/modules/curriculum/domain/curriculum-types";
import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";

/**
 * Composition-root helper: resolve the acting administrator across owner and access cookies through
 * the identity module's public surface. Throws an `AuthError` (401) when unauthenticated. The
 * `admin` curation rule itself is enforced by the curriculum service (`curriculum-slice.md` §7).
 */
export async function resolveCurriculumActor(request: NextRequest): Promise<CurriculumActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
