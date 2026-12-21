import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  createEditorialCollection,
  type CreateCollectionInput,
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
  throw new AuthError("You do not have permission to create Collections.", "AUTH_FORBIDDEN", 403);
}

/** Create a new editorial collection for Watch discovery. */
export async function POST(request: NextRequest) {
  try {
    await requireSettingsAdmin(request);
    const body = (await request.json().catch(() => null)) as Partial<CreateCollectionInput> | null;
    if (!body?.slug?.trim() || !body?.titleEn?.trim()) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "slug and titleEn are required." } },
        { status: 400 },
      );
    }
    const collection = await createEditorialCollection({
      slug: body.slug,
      titleEn: body.titleEn,
      titleBn: body.titleBn,
      subtitleEn: body.subtitleEn,
      subtitleBn: body.subtitleBn,
      badgeLabel: body.badgeLabel,
      displayOrder: body.displayOrder,
      isVisible: body.isVisible,
    });
    return NextResponse.json(
      { collection },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
