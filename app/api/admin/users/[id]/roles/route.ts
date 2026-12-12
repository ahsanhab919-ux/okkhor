import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import {
  getSessionFromAccessToken,
  grantUserRole,
  revokeUserRole,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { MemberRosterEntry, UserProfile } from "@/src/modules/identity/domain/auth-types";

export const runtime = "nodejs";

const roleMutationSchema = z.object({
  role: z.enum(["learner", "scholar", "admin", "super_admin"]),
});

function toRosterEntry(user: UserProfile): MemberRosterEntry {
  return {
    id: user.id,
    displayName: user.displayName,
    roles: user.roles,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

/** Admin-only role grant endpoint backed by identity's `grantUserRole`. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return authErrorResponse(new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401), request);
  }

  try {
    const session = await getSessionFromAccessToken(token);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = roleMutationSchema.safeParse(body);

    if (!parsed.success) {
      throw new AuthError(
        "A valid role (learner, scholar, admin, or super_admin) is required.",
        "AUTH_VALIDATION_FAILED",
        400,
      );
    }

    const user = await grantUserRole(
      { id: session.user.id, roles: session.user.roles, claims: session.claims },
      id,
      parsed.data.role,
    );

    return NextResponse.json({ user: toRosterEntry(user) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Admin-only role revocation endpoint backed by identity's `revokeUserRole`. */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return authErrorResponse(new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401), request);
  }

  try {
    const session = await getSessionFromAccessToken(token);
    const { id } = await context.params;
    const roleParam = request.nextUrl.searchParams.get("role");
    const rawBody = roleParam ? { role: roleParam } : await request.json();
    const parsed = roleMutationSchema.safeParse(rawBody);

    if (!parsed.success) {
      throw new AuthError(
        "A valid role (learner, scholar, admin, or super_admin) is required.",
        "AUTH_VALIDATION_FAILED",
        400,
      );
    }

    const user = await revokeUserRole(
      { id: session.user.id, roles: session.user.roles, claims: session.claims },
      id,
      parsed.data.role,
    );

    return NextResponse.json({ user: toRosterEntry(user) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
