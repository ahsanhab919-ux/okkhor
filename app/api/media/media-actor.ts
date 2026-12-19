import type { NextRequest } from "next/server";

import type { MediaActor } from "@/src/modules/media/domain/media-types";
import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";

/**
 * Composition-root helper: resolve the acting user across owner and access cookies through the
 * identity module's public surface. Throws an `AuthError` (401) when unauthenticated. Shared by
 * the media-ingestion routes under `app/api/media/**`.
 */
export async function resolveMediaActor(request: NextRequest): Promise<MediaActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
