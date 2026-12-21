import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { verifyMemberProfilePin } from "@/src/modules/identity/application/member-profiles-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

export const runtime = "nodejs";

async function resolveSession(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }
  return getSessionFromAccessToken(accessToken);
}

/** Verifies the 4-digit Profile Lock PIN for one of the signed-in member's sub-profiles. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await resolveSession(request);
    const { id } = await context.params;
    const limited = await enforceApiRateLimitResponse("profilePinVerify", `${session.user.id}:${id}`);
    if (limited) return limited;
    const body = await request.json();
    const result = await verifyMemberProfilePin(session.user.id, id, body);

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
