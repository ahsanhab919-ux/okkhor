import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken, grantUserRole } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

const grantRoleSchema = z.object({
  role: z.enum(["learner", "scholar", "admin"]),
});

/** Admin-only role grant endpoint backed by identity's `grantUserRole`. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return authErrorResponse(new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401));
  }

  try {
    const session = await getSessionFromAccessToken(token);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = grantRoleSchema.safeParse(body);

    if (!parsed.success) {
      throw new AuthError("A valid role (learner, scholar, or admin) is required.", "AUTH_VALIDATION_FAILED", 400);
    }

    const user = await grantUserRole(
      { id: session.user.id, roles: session.user.roles },
      id,
      parsed.data.role,
    );

    return NextResponse.json({ user });
  } catch (error) {
    return authErrorResponse(error);
  }
}
