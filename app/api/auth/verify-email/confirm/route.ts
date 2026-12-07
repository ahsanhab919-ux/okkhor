import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { getSessionFromAccessToken, verifyEmail } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member even while the email gate is closed (2b §6.5). */
async function resolveUnverifiedActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken, { allowUnverified: true });
}

/**
 * The email-verification confirm behind `POST /api/auth/verify-email/confirm` (2b §6.3, §6.7). The
 * code is brute-force limited per client; the account comes from the session. The verified session
 * rotates **within the caller's family** (2d D-11) rather than forking a second live session.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("emailVerifyConfirm", getClientIdentifier(request));

    const actor = await resolveUnverifiedActor(request);
    const body = await request.json();
    const result = await verifyEmail({ id: actor.user.id, sessionId: actor.sessionId }, body);

    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
