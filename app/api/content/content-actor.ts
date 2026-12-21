import type { NextRequest } from "next/server";

import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";

/**
 * Composition-root helper: resolve the acting user across owner and access cookies through the
 * identity module's public surface. Throws an `AuthError` (401) when unauthenticated. Shared by the
 * authoring routes and the reviewer routes under `app/api/content/**`.
 */
export async function resolveContentActor(request: NextRequest): Promise<ContentAuthor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
