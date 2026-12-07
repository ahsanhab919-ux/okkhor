import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  getSessionFromAccessToken,
  removePhoneNumber,
  requestPhoneVerification,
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
 * Sets or changes the acting member's mobile number and issues a `phone_verify` code (2c §6.3). The
 * phone travels in the body because it must be written, unlike the email resend which targets the
 * account's stored address.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveActor(request);
    await enforceAuthRateLimit("phoneVerifyRequest", actor.user.email);
    const body = await request.json();
    await requestPhoneVerification({ id: actor.user.id }, body);

    return authJson({ sent: true });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Removes the acting member's mobile number and its verified stamp (2c §6.3, D-7). */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveActor(request);
    const user = await removePhoneNumber({ id: actor.user.id });

    return authJson({ user });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
