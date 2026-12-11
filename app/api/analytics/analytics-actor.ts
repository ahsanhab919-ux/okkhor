import type { NextRequest } from "next/server";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

/**
 * Resolves the acting member from the access-token cookie. Emission stays open to signed-out viewers
 * — a free sample's telemetry must land — so an **absent** token is anonymous (`null`), not a
 * failure. A token that is present but fails verification, however, is a forged or stale credential:
 * it is rejected with a 401 rather than silently degraded, so a tampered cookie cannot earn
 * attribution (`M12`).
 */
export async function resolveAnalyticsActor(request: NextRequest): Promise<{ id: string } | null> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return null;
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);
    return { id: session.user.id };
  } catch {
    throw new AnalyticsError(
      "Your session is no longer valid. Sign in again to continue.",
      "ANALYTICS_UNAUTHORIZED",
      401,
    );
  }
}
