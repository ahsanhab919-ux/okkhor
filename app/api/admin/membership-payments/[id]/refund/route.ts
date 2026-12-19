import { NextRequest, NextResponse } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { membershipErrorResponse } from "@/src/modules/membership/api/membership-http";
import { refundMembershipPayment } from "@/src/modules/membership/application/membership-service";

export const runtime = "nodejs";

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

/**
 * The admin-only refund rail: refunds one confirmed membership payment at the gateway and records
 * it as `refunded`. The route trusts the session's own roles; `refundMembershipPayment` re-checks
 * the `admin` gate so the rule lives with the decision, not only here.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await resolveStaffSession(request);
    const { id } = await context.params;
    const body = (await request.json()) as {
      reason?: string;
      revokeAccess?: boolean;
      idempotencyKey?: string;
    };
    // A retried request carries the same key (header or body) so the second attempt replays the
    // first instead of issuing a second refund.
    const idempotencyKey =
      request.headers.get("idempotency-key")?.trim() || body.idempotencyKey?.trim() || undefined;
    const payment = await refundMembershipPayment(
      { id: session.user.id, roles: session.user.roles, claims: session.claims },
      id,
      {
        reason: body.reason?.trim() || "admin_initiated",
        revokeAccess: Boolean(body.revokeAccess),
        idempotencyKey,
      },
    );

    return NextResponse.json({ payment });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return membershipErrorResponse(error, request);
  }
}
