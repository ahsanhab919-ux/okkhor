import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  createMemberProfile,
  listMemberProfiles,
} from "@/src/modules/identity/application/member-profiles-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";

export const runtime = "nodejs";

async function resolveSession(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }
  return getSessionFromAccessToken(accessToken);
}

/** Lists the signed-in member's sub-profiles and their plan's maximum profile allowance. */
export async function GET(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    const membership = await getMembershipState(session.user.id);
    const { profiles, maxProfiles } = await listMemberProfiles(
      session.user.id,
      session.user.displayName,
      membership.tier,
    );

    return authJson({ profiles, maxProfiles, tier: membership.tier ?? "standard" });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Creates a new sub-profile for the signed-in member, bounded by their plan tier. */
export async function POST(request: NextRequest) {
  try {
    const session = await resolveSession(request);
    const membership = await getMembershipState(session.user.id);
    const body = await request.json();
    const profile = await createMemberProfile(
      session.user.id,
      session.user.displayName,
      membership.tier,
      body,
    );

    return authJson({ profile }, { status: 201 });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
