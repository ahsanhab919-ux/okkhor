import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

/**
 * Resolves the acting member from the access-token cookie, or `null` when the request is anonymous.
 * Analytics emission is public, so a missing or invalid token degrades to anonymous rather than 401.
 */
export async function resolveOptionalAnalyticsActor(request: NextRequest): Promise<{ id: string } | null> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return null;
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);
    return { id: session.user.id };
  } catch {
    return null;
  }
}
