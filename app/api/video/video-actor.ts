import type { NextRequest } from "next/server";

import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";
import type { VideoActor } from "@/src/modules/video/domain/video-types";

/**
 * Composition-root helper: resolve the acting administrator across owner and access cookies through
 * the identity module's public surface. Throws an `AuthError` (401) when unauthenticated. The
 * `admin` production rule itself is enforced by the video service (`video-studio-slice.md` §7).
 */
export async function resolveVideoActor(request: NextRequest): Promise<VideoActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
