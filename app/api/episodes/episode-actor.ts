import type { NextRequest } from "next/server";

import type { EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";

/**
 * Composition-root helper: resolve the acting user across owner and access cookies through the
 * identity module's public surface. Publishing is no longer a separate grant — the service derives
 * whether an actor may publish from the episode's owner and the administrator role — so the actor
 * carries only the identity facts. Throws an `AuthError` (401) when unauthenticated. Shared by
 * every authoring, publishing, and review route under `app/api/episodes/**`.
 */
export async function resolveEpisodeActor(request: NextRequest): Promise<EpisodeActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
