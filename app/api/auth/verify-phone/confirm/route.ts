import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  getSessionFromAccessToken,
  verifyPhone,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member; the phone flow is only reachable behind the email gate (2c §6.3). */
async function resolveActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken);
}

/**
 * The phone-verification confirm behind `POST /api/auth/verify-phone/confirm` (2c §6.3). The code is
 * brute-force limited per client; the account comes from the session, and no session is re-minted
 * (D-6) — the phone is not an auth factor.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("phoneVerifyConfirm", getClientIdentifier(request));

    const actor = await resolveActor(request);
    const body = await request.json();
    const user = await verifyPhone({ id: actor.user.id }, body);

    return authJson({ user });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
