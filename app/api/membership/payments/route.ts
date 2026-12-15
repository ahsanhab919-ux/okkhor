import type { NextRequest } from "next/server";

import { normalizeLocale } from "@/src/modules/experience/i18n";
import { buildAccountMembershipHistoryRows } from "@/src/modules/experience/localize";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  membershipErrorResponse,
  membershipJson,
} from "@/src/modules/membership/api/membership-http";
import {
  listMemberPayments,
  MEMBERSHIP_HISTORY_PAGE_SIZE,
  paymentCursorOf,
} from "@/src/modules/membership/application/membership-service";

import { resolveMembershipActor } from "../membership-actor";

export const runtime = "nodejs";

/** The largest page the route will serve, so a crafted `limit` cannot pull an unbounded history. */
const MAX_PAGE_SIZE = 50;

/**
 * The next page of the caller's own payment history, behind the Membership screen's "Load more".
 * Member-scoped: the actor is the signed-in member, so the history is always their own. Rows are
 * returned fully resolved (`ADR-002`), and the keyset `nextCursor` resumes strictly after the last
 * row so paging never skips or repeats a payment.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const params = request.nextUrl.searchParams;

    const locale = normalizeLocale(params.get("locale") ?? undefined);

    const requestedLimit = Number(params.get("limit"));
    const limit =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.max(1, Math.min(Math.floor(requestedLimit), MAX_PAGE_SIZE))
        : MEMBERSHIP_HISTORY_PAGE_SIZE;

    const beforeCreatedAt = params.get("beforeCreatedAt");
    const beforeId = params.get("beforeId");
    const before =
      beforeCreatedAt && beforeId ? { createdAt: beforeCreatedAt, id: beforeId } : undefined;

    const payments = await listMemberPayments(actor.id, { limit, before });

    return membershipJson({
      rows: buildAccountMembershipHistoryRows(locale, payments),
      nextCursor:
        payments.length === limit ? paymentCursorOf(payments[payments.length - 1]) : null,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return membershipErrorResponse(error, request);
  }
}
