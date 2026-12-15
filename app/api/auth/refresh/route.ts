import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearAuthCookies,
  setAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyRefreshToken } from "@/src/modules/identity/domain/auth-jwt";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

export const runtime = "nodejs";

/**
 * Rotates the refresh-token pair behind `POST /api/auth/refresh` (2d §6.7, D-13). The `refresh` budget
 * is keyed by the **session id** — `getClientIdentifier` is IP-based and collides behind a NAT — so the
 * token is verified first; a bad signature is a cheap 401 that never touches the rate-limit store. A
 * token bound to a device (D-12) is useless without the matching `okkhor_device` cookie.
 */
export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

    if (!refreshToken) {
      throw new AuthError("Refresh token is required.", "AUTH_UNAUTHORIZED", 401);
    }

    const payload = await verifyRefreshToken(refreshToken).catch(() => {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    });

    // The session the token points at carries the audience (Task 6). This route mints the member
    // cookie class (`okkhor_access`), which is also the class an **administrator** signs in on — so a
    // staff session is accepted unless it belongs to the **owner**, who holds its own cookie class
    // and refresh route. Refusing the owner here is what keeps a leaked owner refresh token from
    // being redeemed into a member session.
    const repository = getAuthRepository();
    const session = await repository.getSessionById(payload.sessionId);

    if (!session) {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    if (session.audience === "staff") {
      const owner = await repository
        .getUserById(session.userId)
        .then((user) => user?.staffTier === "owner");

      if (owner) {
        throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
      }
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

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    if (error instanceof AuthError && error.status === 429) {
      return authErrorResponse(error, request);
    }

    const response = authErrorResponse(error, request);
    clearAuthCookies(response);

    return response;
  }
}
