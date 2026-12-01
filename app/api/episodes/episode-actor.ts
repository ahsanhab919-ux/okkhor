import type { NextRequest } from "next/server";

import type { EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

/**
 * Composition-root helper: resolve the acting user from the access-token cookie through the
 * identity module's public surface, and join the explicit publishing grant from
 * `episode_publishers`. Throws an `AuthError` (401) when unauthenticated. Shared by every
 * authoring and review route under `app/api/episodes/**`.
 */
export async function resolveEpisodeActor(request: NextRequest): Promise<EpisodeActor> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);
  const canPublish = await getEpisodeRepository().isPublisher(session.user.id);

  return { id: session.user.id, roles: session.user.roles, canPublish };
}
