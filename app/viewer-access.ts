import type { NextRequest } from "next/server";

import type { ViewerAccess } from "@/src/modules/episodes/application/playback-access";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";

/**
 * Composition-root helper: resolves the viewer's membership facts for read paths that do not
 * require a session. A signed-out visitor — or a token that no longer resolves — has no access
 * (`hasActiveAccess` returns `false` for any member without an open window). Shared by the episode
 * detail route and the HLS playlist broker.
 */
export async function resolveViewerAccess(request: NextRequest): Promise<ViewerAccess> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return { hasActiveAccess: false };
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return { hasActiveAccess: await hasActiveAccess(session.user.id) };
  } catch {
    return { hasActiveAccess: false };
  }
}
