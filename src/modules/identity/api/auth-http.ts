import { NextRequest, NextResponse } from "next/server";

import { resolveTrustedClientIp } from "@/src/modules/gateway/domain/client-ip";
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  ADMIN_TOTP_MAX_AGE_SECONDS,
  ADMIN_TOTP_TOKEN_COOKIE,
  AUTH_HOP_COOKIE,
  AUTH_HOP_MAX_AGE_SECONDS,
  DEVICE_TOKEN_COOKIE,
  DEVICE_TOKEN_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  OWNER_ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS,
  OWNER_REFRESH_TOKEN_COOKIE,
  OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS,
  OWNER_TOTP_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AuthTokens } from "@/src/modules/identity/domain/auth-types";
import { apiErrorResponse } from "@/src/shared/http/api-error";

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

export function setAuthCookies(
  response: NextResponse,
  tokens: AuthTokens,
  options?: { rememberMe?: boolean },
) {
  const persistent = options?.rememberMe !== false;

  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    ...(persistent ? { maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS } : {}),
  });

  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    ...(persistent ? { maxAge: REFRESH_TOKEN_MAX_AGE_SECONDS } : {}),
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

  clearAuthHopCookie(response);
}

/**
 * Drops the one-shot silent-refresh marker (`session-refresh-filter.ts`). The edge sets it on the hop
 * itself — it has no `NextResponse` and writes a raw `Set-Cookie` — so this side only ever clears it:
 * with `clearAuthCookies` on a rejected rotation, and on logout with the rest of the pair.
 */
export function clearAuthHopCookie(response: NextResponse) {
  response.cookies.set(AUTH_HOP_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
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

/**
 * The admin second-factor handle (WP-C, C8). A distinct cookie from the member step-up handle so the
 * two can never be exchanged; scoped to `/api/auth` where its readers live.
 */
export function setAdminTotpCookie(response: NextResponse, token: string) {
  response.cookies.set(ADMIN_TOTP_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: ADMIN_TOTP_MAX_AGE_SECONDS,
  });
}

export function clearAdminTotpCookie(response: NextResponse) {
  response.cookies.set(ADMIN_TOTP_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}

/**
 * The owner cookie class (spec §4.3). A distinct *name*, not a distinct path — so a member session
 * and an owner session can be neither confused nor swapped. The refresh token and the second-factor
 * handle are narrowed to `/api/auth` where their readers live; the access token stays `/` because the
 * page components read it, exactly as the member class does.
 */
export function setOwnerAuthCookies(response: NextResponse, tokens: AuthTokens) {
  response.cookies.set(OWNER_ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS,
  });

  response.cookies.set(OWNER_REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
}

export function clearOwnerAuthCookies(response: NextResponse) {
  response.cookies.set(OWNER_ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(OWNER_REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}

/** The owner second factor: the `okkhor_admin_totp` pattern under an owner-only name (spec §4.3). */
export function setOwnerTotpCookie(response: NextResponse, token: string) {
  response.cookies.set(OWNER_TOTP_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: ADMIN_TOTP_MAX_AGE_SECONDS,
  });
}

export function clearOwnerTotpCookie(response: NextResponse) {
  response.cookies.set(OWNER_TOTP_TOKEN_COOKIE, "", {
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
 * Derives a stable identifier for abuse controls from the request, following the trust model in
 * `gateway/domain/client-ip.ts` (SP4 §6.4, D-6). The connection peer — `request.ip` where the
 * platform exposes it, otherwise the Caddy-overwritten `x-real-ip` — is the default, and the
 * edge-injected `cf-connecting-ip` is honoured only when that peer is a verified Cloudflare range.
 * A `cf-connecting-ip` spoofed by a direct-to-origin request (non-CF peer) is therefore ignored, and
 * the client-controllable `x-forwarded-for` is never read. Returns the `"unknown"` sentinel in
 * dev/test, where the middleware has not already rejected the edge-less case.
 */
export function getClientIdentifier(request: NextRequest) {
  const socketIp = (request as unknown as { ip?: string }).ip;
  const peerIp = socketIp || request.headers.get("x-real-ip") || undefined;

  return (
    resolveTrustedClientIp({
      peerIp,
      cfConnectingIp: request.headers.get("cf-connecting-ip") ?? undefined,
    }) || "unknown"
  );
}

/**
 * The single failure choke point for every identity-backed endpoint. It delegates to the shared
 * `apiErrorResponse`, so an `AuthError` (with its optional field-level `details`) is surfaced
 * uniformly with the rest of the app: `{ error: { code, message, details?, requestId } }`, the id
 * echoed on the response, a malformed JSON body as a 400, anything else as a logged 500.
 */
export function authErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "auth",
    isDomainError: (candidate): candidate is AuthError => candidate instanceof AuthError,
    validationCode: "AUTH_VALIDATION_FAILED",
    unknownCode: "AUTH_UNKNOWN",
    unknownMessage: "Unexpected authentication failure.",
  });
}
