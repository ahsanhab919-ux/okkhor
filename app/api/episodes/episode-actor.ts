import type { NextRequest } from "next/server";

import type { EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

/**
 * Composition-root helper: resolve the acting user from the access-token cookie through the
 * identity module's public surface. Publishing is no longer a separate grant — the service derives
 * whether an actor may publish from the episode's owner and the administrator role — so the actor
 * carries only the identity facts. Throws an `AuthError` (401) when unauthenticated. Shared by
 * every authoring, publishing, and review route under `app/api/episodes/**`.
 */
export async function resolveEpisodeActor(request: NextRequest): Promise<EpisodeActor> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}
