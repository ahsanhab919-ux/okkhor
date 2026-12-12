import { NextRequest, NextResponse } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { membershipErrorResponse } from "@/src/modules/membership/api/membership-http";
import { refundMembershipPayment } from "@/src/modules/membership/application/membership-service";

export const runtime = "nodejs";

/**
 * The admin-only refund rail: refunds one confirmed membership payment at the gateway and records
 * it as `refunded`. The route trusts the session's own roles; `refundMembershipPayment` re-checks
 * the `admin` gate so the rule lives with the decision, not only here.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return NextResponse.json(
      { error: { code: "AUTH_UNAUTHORIZED", message: "Authentication is required." } },
      { status: 401 },
    );
  }

  try {
    const session = await getSessionFromAccessToken(token);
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
    return membershipErrorResponse(error, request);
  }
}
