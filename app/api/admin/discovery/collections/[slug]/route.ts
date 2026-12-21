import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  updateEditorialCollection,
  type UpdateCollectionInput,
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
  throw new AuthError("You do not have permission to edit Collections.", "AUTH_FORBIDDEN", 403);
}

/** Update an editorial collection's bilingual titles, badge, or visibility. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    await requireSettingsAdmin(request);
    const { slug } = await context.params;
    const body = (await request.json().catch(() => null)) as UpdateCollectionInput | null;

    if (!body) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "Request body is required." } },
        { status: 400 },
      );
    }

    const collection = await updateEditorialCollection(slug, body);
    if (!collection) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Collection not found." } },
        { status: 404 },
      );
    }

    return NextResponse.json(
      { collection },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
