import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  getSessionFromAccessToken,
  requestEmailVerification,
} from "@/src/modules/identity/application/auth-service";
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
 * Re-issues and re-delivers the member's email-verification code (2b §6.7). The account comes from
 * the session, never the body, so a caller can only re-send their own code.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveUnverifiedActor(request);
    await enforceAuthRateLimit("emailVerifyRequest", actor.user.email);

    const result = await requestEmailVerification({ id: actor.user.id });

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
