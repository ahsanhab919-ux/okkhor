import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  deleteOrganizationBySlug,
  upsertOrganization,
  type UpsertOrganizationInput,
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
  throw new AuthError("You do not have permission to manage Organizations.", "AUTH_FORBIDDEN", 403);
}

/** Create or update a Big Tech company or University organization for Watch discovery. */
export async function POST(request: NextRequest) {
  try {
    await requireDiscoveryEditor(request);
    const body = (await request.json().catch(() => null)) as Partial<UpsertOrganizationInput> | null;

    if (!body?.slug?.trim() || !body?.name?.trim()) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "slug and name are required." } },
        { status: 400 },
      );
    }

    const organization = await upsertOrganization({
      slug: body.slug,
      name: body.name,
      kind: body.kind === "university" ? "university" : "company",
      focusSummary: body.focusSummary,
      disclaimerText: body.disclaimerText,
      displayOrder: body.displayOrder,
      isActive: body.isActive,
    });

    return NextResponse.json(
      { organization },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}

/** Delete an Organization by slug query parameter (`?slug=...`). */
export async function DELETE(request: NextRequest) {
  try {
    await requireDiscoveryEditor(request);
    const slug = request.nextUrl.searchParams.get("slug")?.trim() ?? "";
    if (!slug) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "slug query parameter is required." } },
        { status: 400 },
      );
    }
    const deleted = await deleteOrganizationBySlug(slug);
    if (!deleted) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Organization not found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, slug }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
