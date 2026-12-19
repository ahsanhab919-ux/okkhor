import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearOwnerAuthCookies,
  setOwnerAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, OWNER_REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyRefreshToken } from "@/src/modules/identity/domain/auth-jwt";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

export const runtime = "nodejs";

/**
 * Rotates the owner's refresh-token pair behind `POST /api/auth/owner/refresh`. The session the
 * token points at must carry `audience === "staff"` (Task 6) — this route mints only the owner
 * cookie class, so a member session presented here is refused. Keyed by session id, like the member
 * route.
 */
export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get(OWNER_REFRESH_TOKEN_COOKIE)?.value;

    if (!refreshToken) {
      throw new AuthError("Refresh token is required.", "AUTH_UNAUTHORIZED", 401);
    }

    const payload = await verifyRefreshToken(refreshToken).catch(() => {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    });

    const session = await getAuthRepository().getSessionById(payload.sessionId);

    if (!session || session.audience !== "staff") {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    const user = await getAuthRepository().getUserById(session.userId);
    if (!user || user.accountKind !== "staff" || user.staffTier !== "owner") {
      throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
    }

    await enforceAuthRateLimit("refresh", payload.sessionId);

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await refreshUserSession(refreshToken, {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
    });
    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setOwnerAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    if (error instanceof AuthError && error.status === 429) {
      return authErrorResponse(error, request);
    }

    const response = authErrorResponse(error, request);
    clearOwnerAuthCookies(response);

    return response;
  }
}
