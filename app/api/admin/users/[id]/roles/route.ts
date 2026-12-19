import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import {
  getSessionFromAccessToken,
  grantUserRole,
  revokeUserRole,
} from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import type { MemberRosterEntry, UserProfile } from "@/src/modules/identity/domain/auth-types";

export const runtime = "nodejs";

const roleMutationSchema = z.object({
  role: z.enum(["learner", "scholar"]),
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

async function resolveStaffSession(request: NextRequest) {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!ownerToken && !accessToken) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }

  let firstError: unknown;
  let fallbackSession: Awaited<ReturnType<typeof getSessionFromAccessToken>> | undefined;

  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      if (isStaff(session.claims)) {
        return session;
      }
      fallbackSession ??= session;
    } catch (error) {
      firstError ??= error;
    }
  }

  if (fallbackSession) {
    return fallbackSession;
  }

  throw firstError ?? new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
}

/** Admin-only role grant endpoint backed by identity's `grantUserRole`. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await resolveStaffSession(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = roleMutationSchema.safeParse(body);

    if (!parsed.success) {
      throw new AuthError(
        "A valid role (learner or scholar) is required.",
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
  try {
    const session = await resolveStaffSession(request);
    const { id } = await context.params;
    const roleParam = request.nextUrl.searchParams.get("role");
    const rawBody = roleParam ? { role: roleParam } : await request.json();
    const parsed = roleMutationSchema.safeParse(rawBody);

    if (!parsed.success) {
      throw new AuthError(
        "A valid role (learner or scholar) is required.",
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
