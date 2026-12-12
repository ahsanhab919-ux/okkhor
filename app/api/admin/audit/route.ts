import { NextRequest, NextResponse } from "next/server";

import {
  getSessionFromAccessToken,
  listAdminAudit,
} from "@/src/modules/identity/application/auth-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/**
 * Reads the admin authn audit trail (WP-C, C10). The actor is resolved from the access-token cookie;
 * an unauthenticated caller gets 401 and a non-admin gets 403 (the service re-checks the role).
 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return authErrorResponse(
      new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401),
    );
  }

  try {
    const session = await getSessionFromAccessToken(token);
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
