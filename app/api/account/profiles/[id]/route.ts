import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  deleteMemberProfile,
  updateMemberProfile,
} from "@/src/modules/identity/application/member-profiles-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

async function resolveSession(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }
  return getSessionFromAccessToken(accessToken);
}

/** Updates one of the signed-in member's sub-profiles (name, avatar, kids flag, or devices). */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await resolveSession(request);
    const { id } = await context.params;
    const body = await request.json();
    const profile = await updateMemberProfile(session.user.id, id, body);

    return authJson({ profile });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Deletes a non-default sub-profile owned by the signed-in member. */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await resolveSession(request);
    const { id } = await context.params;
    await deleteMemberProfile(session.user.id, id);

    return authJson({ deleted: true });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
