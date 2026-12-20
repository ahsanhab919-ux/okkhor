import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  assignEpisodeDiscovery,
  type AssignEpisodeDiscoveryInput,
} from "@/src/modules/discovery/infrastructure/discovery-store";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope, isStaff } from "@/src/modules/identity/domain/staff-authorization";

export const runtime = "nodejs";

async function requireDiscoveryEditor(request: NextRequest) {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!ownerToken && !accessToken) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }
  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      if (
        isStaff(session.claims) &&
        (hasScope(session.claims, "settings-admin") || hasScope(session.claims, "content-review"))
      ) {
        return session;
      }
    } catch {
      // try next cookie
    }
  }
  throw new AuthError("You do not have permission to assign episode discovery zones.", "AUTH_FORBIDDEN", 403);
}

/** Assign a single episode to multiple Discovery Zones, Organizations, Series/Season, and Original/Exclusive flags. */
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireDiscoveryEditor(request);
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as AssignEpisodeDiscoveryInput | null;

    if (!body) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "JSON body is required." } },
        { status: 400 },
      );
    }

    const assignment = await assignEpisodeDiscovery(id, body, session.user.id);
    if (!assignment) {
      return NextResponse.json(
        { error: { code: "EPISODE_NOT_FOUND", message: "Episode not found." } },
        { status: 404 },
      );
    }

    return NextResponse.json(
      { assignment },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
