import { NextRequest, NextResponse } from "next/server";

import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  DEVICE_TOKEN_COOKIE,
  DEVICE_TOKEN_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AuthTokens } from "@/src/modules/identity/domain/auth-types";

/**
 * Every auth cookie is `HttpOnly` + `SameSite=Strict` (`Secure` in production). The refresh and
 * step-up cookies are further narrowed to `/api/auth`, where both their readers live, so the
 * long-lived token never rides along on ordinary app requests (2d spec §6.6). A `clear*` helper must
 * repeat the exact `Path` its setter used or the browser keeps the stale cookie.
 */
const AUTH_API_PATH = "/api/auth";

function isSecureCookie() {
  return process.env.NODE_ENV === "production";
}

export function setAuthCookies(response: NextResponse, tokens: AuthTokens) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS,
  });

  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
}

export function clearAuthCookies(response: NextResponse) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}

export function setDeviceCookie(response: NextResponse, rawDeviceId: string) {
  response.cookies.set(DEVICE_TOKEN_COOKIE, rawDeviceId, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: DEVICE_TOKEN_MAX_AGE_SECONDS,
  });
}

export function clearDeviceCookie(response: NextResponse) {
  response.cookies.set(DEVICE_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  });
}

export function setStepUpCookie(response: NextResponse, token: string) {
  response.cookies.set(STEPUP_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: LOGIN_STEPUP_MAX_AGE_SECONDS,
  });
}

export function clearStepUpCookie(response: NextResponse) {
  response.cookies.set(STEPUP_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}

export function authJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

/**
 * Derives a stable identifier for abuse controls from the request. Prefers edge-injected headers
 * (`cf-connecting-ip`, `x-real-ip`) and falls back to the rightmost `x-forwarded-for` hop added
 * by the trusted reverse proxy so clients cannot trivially spoof the leftmost entry.
 */
export function getClientIdentifier(request: NextRequest) {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");

  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    const rightmost = hops[hops.length - 1];

    if (rightmost) {
      return rightmost;
    }
  }

  return "unknown";
}

export function authErrorResponse(error: unknown) {
  if (error instanceof AuthError) {
    return authJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return authJson(
      {
        error: {
          code: "AUTH_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  console.error("[auth] Unexpected authentication failure.", error);

  return authJson(
    {
      error: {
        code: "AUTH_UNKNOWN",
        message: "Unexpected authentication failure.",
      },
    },
    { status: 500 },
  );
}
