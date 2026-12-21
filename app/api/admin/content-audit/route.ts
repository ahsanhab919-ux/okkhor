import { NextRequest } from "next/server";

import { listContentAudit } from "@/src/modules/audit/application/audit-service";
import { auditErrorResponse, auditJson } from "@/src/modules/audit/api/audit-http";
import type { ContentAuditEntityType } from "@/src/modules/audit/domain/audit-types";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";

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
 * Reads the immutable content-audit ledger (publishing, unpublishing, and takedown actions). The
 * actor is resolved from the staff/owner access-token cookie; an unauthenticated caller gets 401
 * and a non-admin gets 403 (the service re-checks the role). An optional `entityType`/`entityId`
 * pair narrows the read to one episode or content item.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await resolveStaffSession(request);
    const entityTypeParam = request.nextUrl.searchParams.get("entityType");
    const entityIdParam = request.nextUrl.searchParams.get("entityId");
    const limitParam = request.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;

    const entries = await listContentAudit(
      { id: session.user.id, roles: session.user.roles, claims: session.claims },
      {
        entityType: entityTypeParam ? (entityTypeParam as ContentAuditEntityType) : undefined,
        entityId: entityIdParam ?? undefined,
        limit,
      },
    );

    return auditJson({ entries });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return auditErrorResponse(error, request);
  }
}
