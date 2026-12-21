import { NextRequest, NextResponse } from "next/server";

import {
  getSessionFromAccessToken,
  listAdminAudit,
} from "@/src/modules/identity/application/auth-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";

export const runtime = "nodejs";

async function resolveStaffSession(request: NextRequest) {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!ownerToken && !accessToken) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }

  let firstError: unknown;
  let fallbackSession: Awaited<ReturnType<typeof getSessionFromAccessToken>> | undefined;

  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      if (isStaff(session.claims)) {
        return session;
      }
      fallbackSession ??= session;
    } catch (error) {
      firstError ??= error;
    }
  }

  if (fallbackSession) {
    return fallbackSession;
  }

  throw firstError ?? new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
}

/**
 * Reads the admin authn audit trail (WP-C, C10). The actor is resolved from the staff/owner
 * access-token cookie; an unauthenticated caller gets 401 and a non-admin gets 403 (the service
 * re-checks the role).
 */
export async function GET(request: NextRequest) {
  try {
    const session = await resolveStaffSession(request);
    const entries = await listAdminAudit({
      id: session.user.id,
      roles: session.user.roles,
      claims: session.claims,
    });

    return NextResponse.json({ entries });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
