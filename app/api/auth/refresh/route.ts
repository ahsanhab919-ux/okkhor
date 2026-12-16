import { NextRequest, NextResponse } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearAuthCookies,
  setAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { DEVICE_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyRefreshToken } from "@/src/modules/identity/domain/auth-jwt";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

export const runtime = "nodejs";

/**
 * Rotates the refresh-token pair (2d §6.7, D-13). The `refresh` budget is keyed by the **session id** —
 * `getClientIdentifier` is IP-based and collides behind a NAT — so the token is verified first; a bad
 * signature is a cheap 401 that never touches the rate-limit store. A token bound to a device (D-12)
 * is useless without the matching `okkhor_device` cookie. Shared by `POST` and the `GET` hop below, so
 * the two can never drift apart on what a refresh actually means.
 */
async function rotateSession(request: NextRequest) {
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

  return refreshUserSession(refreshToken, {
    deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
  });
}

/** The credential-island refresh: rotates the pair in place and answers with the session payload. */
export async function POST(request: NextRequest) {
  try {
    const result = await rotateSession(request);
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

/**
 * The origin the browser used, for the hop's absolute `Location`. Next.js resolves `request.nextUrl`
 * from the forwarded host inside `middleware.ts`, but a Node route handler derives it from the
 * connection's own `Host` — behind Caddy + Cloudflare that is the internal container address
 * (`https://0.0.0.0:3000`), and a `Location` built from it sends a real browser to an unreachable host
 * (`ERR_ADDRESS_INVALID`). The proxies always set `X-Forwarded-Host` / `X-Forwarded-Proto` — the CSRF
 * filter already trusts the former for its own host check — so prefer them and fall back to
 * `request.nextUrl.origin` for direct-to-app and local development.
 */
function resolveRequestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();

  if (!forwardedHost) {
    return request.nextUrl.origin;
  }

  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "");

  return `${proto}://${forwardedHost}`;
}

/**
 * The silent refresh hop the edge redirects a lapsed document navigation through
 * (`session-refresh-filter.ts`). A redirect can only be a `GET`, and the refresh cookie is scoped to
 * `/api/auth`, so this route is the one place a *navigation* — which never carries the refresh token —
 * can still rotate the pair. On success the browser continues to the page it asked for, now carrying a
 * fresh access cookie; on failure it lands on `/auth` with the same `next`, which is where a genuinely
 * expired 7-day token has always ended up.
 */
export async function GET(request: NextRequest) {
  const next = resolveSafeNextPath(request.nextUrl.searchParams.get("next"), "/home");
  const origin = resolveRequestOrigin(request);

  try {
    const result = await rotateSession(request);
    const response = NextResponse.redirect(new URL(next, origin), 307);

    setAuthCookies(response, result.tokens);

    return response;
  } catch {
    const bounce = new URL("/auth", origin);
    bounce.searchParams.set("next", next);
    const response = NextResponse.redirect(bounce, 307);

    clearAuthCookies(response);

    return response;
  }
}
