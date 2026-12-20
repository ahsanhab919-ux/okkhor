import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  updateWatchSections,
  type UpdateWatchSectionInput,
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

async function requireSettingsAdmin(request: NextRequest) {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!ownerToken && !accessToken) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }
  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      if (isStaff(session.claims) && hasScope(session.claims, "settings-admin")) {
        return session;
      }
    } catch {
      // try next cookie
    }
  }
  throw new AuthError("You do not have permission to manage Watch sections.", "AUTH_FORBIDDEN", 403);
}

/** Update Watch page section display order, enabled flags, and auto-hide-empty settings. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireSettingsAdmin(request);
    const body = (await request.json().catch(() => null)) as {
      sections?: UpdateWatchSectionInput[];
    } | null;

    if (!body || !Array.isArray(body.sections) || body.sections.length === 0) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "sections array is required." } },
        { status: 400 },
      );
    }

    const sections = await updateWatchSections(body.sections, session.user.id);
    return NextResponse.json({ sections }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
