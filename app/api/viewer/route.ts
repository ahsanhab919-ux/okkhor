import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

function initialsOf(displayName: string): string {
  const letters = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");

  return letters.join("") || "?";
}

/**
 * The viewer cluster the consumer chrome's island fetches (`cacheable-public-surface.md` §7.3). It is
 * intentionally NOT cached: it is a per-visitor read behind the auth gate, and the shell that renders
 * the island is the cacheable artifact. Session-less callers get `viewer: null` rather than a 401, so
 * the island's anonymous state is a normal response, not an error.
 */
export async function GET(request: NextRequest) {
  try {
    const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

    if (!accessToken) {
      return Response.json({ viewer: null, unread: 0, membershipActive: false }, { headers: { "cache-control": "no-store" } });
    }

    const session = await getSessionFromAccessToken(accessToken);
    const [unread, membership] = await Promise.all([
      countUnreadNotifications({ id: session.user.id }),
      getMembershipState(session.user.id),
    ]);

    return Response.json(
      {
        viewer: {
          id: session.user.id,
          name: session.user.displayName,
          initials: initialsOf(session.user.displayName),
          roles: session.user.roles,
        },
        unread,
        membershipActive: membership.status === "active",
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}
