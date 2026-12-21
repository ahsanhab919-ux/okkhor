import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";

export type ResolvedRequestSession = Awaited<ReturnType<typeof getSessionFromAccessToken>>;

/**
 * Resolves a request session across both cookie classes (`okkhor_owner_access` and `okkhor_access`)
 * without shadowing: if the owner cookie is expired or invalid, it falls through to the access
 * cookie rather than rejecting immediately. When both cookies are valid, a staff session takes
 * precedence over a member session so an owner who also browses as a member is judged by their
 * staff claims; member-only endpoints continue to resolve seamlessly.
 */
export async function resolveStaffRequestSession(
  request: NextRequest,
): Promise<ResolvedRequestSession> {
  const candidates = [
    request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value,
    request.cookies.get(ACCESS_TOKEN_COOKIE)?.value,
  ].filter((token): token is string => Boolean(token));

  if (candidates.length === 0) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  let fallbackMemberSession: ResolvedRequestSession | undefined;
  let lastError: unknown;

  for (const token of candidates) {
    try {
      const session = await getSessionFromAccessToken(token);
      if (isStaff(session.claims)) {
        return session;
      }
      if (!fallbackMemberSession) {
        fallbackMemberSession = session;
      }
    } catch (error) {
      lastError = error;
    }
  }

  if (fallbackMemberSession) {
    return fallbackMemberSession;
  }

  if (lastError instanceof AuthError) {
    throw lastError;
  }

  throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
}
