import { NextRequest, NextResponse } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";

const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function resolveExpectedHost(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost) {
    return forwardedHost.toLowerCase();
  }

  const hostHeader = request.headers.get("host")?.trim();
  if (hostHeader) {
    return hostHeader.toLowerCase();
  }

  return request.nextUrl.host.toLowerCase();
}

function validateSameOriginCsrf(request: NextRequest): NextResponse | null {
  if (SAFE_HTTP_METHODS.has(request.method.toUpperCase())) {
    return null;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return NextResponse.json(
      {
        error: {
          code: "CSRF_FORBIDDEN",
          message: "Cross-site state-changing requests are not allowed.",
        },
      },
      { status: 403 },
    );
  }

  const originOrReferer =
    request.headers.get("origin")?.trim() || request.headers.get("referer")?.trim();

  if (originOrReferer) {
    try {
      const sourceHost = new URL(originOrReferer).host.toLowerCase();
      const expectedHost = resolveExpectedHost(request);

      if (sourceHost !== expectedHost) {
        return NextResponse.json(
          {
            error: {
              code: "CSRF_FORBIDDEN",
              message: "Origin mismatch on state-changing request.",
            },
          },
          { status: 403 },
        );
      }
    } catch {
      return NextResponse.json(
        {
          error: {
            code: "CSRF_FORBIDDEN",
            message: "Invalid origin header on state-changing request.",
          },
        },
        { status: 403 },
      );
    }
  }

  return null;
}

export async function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const csrfRejection = validateSameOriginCsrf(request);
    return csrfRejection ?? NextResponse.next();
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return redirectToAuth(request);
  }

  try {
    const claims = await verifyAccessTokenEdge(accessToken);

    const { pathname } = request.nextUrl;
    const isVerifyArea = pathname === "/auth/verify" || pathname.startsWith("/auth/verify/");

    // The gate: an unproven email is confined to the verify screen. The verify screen itself is
    // exempt, so the redirect cannot loop (2b §6.5).
    if (!claims.emailVerified && !isVerifyArea) {
      return redirectToVerify(request);
    }

    // The edge sees the JWT only — no revocation check. A token minted before a role grant lacks
    // `admin` for up to the 15-minute access-token TTL; the server-side gate stays authoritative.
    const isAdminArea =
      pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname === "/admin-console" ||
      pathname.startsWith("/admin-console/");

    if (isAdminArea && !claims.roles.includes("admin")) {
      return redirectToAuth(request);
    }

    return NextResponse.next();
  } catch {
    return redirectToAuth(request);
  }
}

/** A top-level navigation that arrived from another site (2d §6.6) — its Strict cookies are absent. */
function isCrossSiteNavigation(request: NextRequest): boolean {
  return request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site";
}

function redirectToAuth(request: NextRequest) {
  const url = request.nextUrl.clone();
  const next = `${url.pathname}${url.search}`;

  // With `SameSite=Strict` on every auth cookie, a top-level cross-site deep link arrives without
  // them. Route it through the same-site bounce hop so the follow-up navigation presents the cookie;
  // `/auth/bounce` is not in the matcher, so it is reachable pre-session and cannot loop (2d §6.6).
  if (isCrossSiteNavigation(request)) {
    const bounceUrl = new URL("/auth/bounce", url.origin);
    bounceUrl.searchParams.set("next", next);
    return NextResponse.redirect(bounceUrl);
  }

  const authUrl = new URL("/auth", url.origin);
  authUrl.searchParams.set("next", next);

  return NextResponse.redirect(authUrl);
}

function redirectToVerify(request: NextRequest) {
  const url = request.nextUrl.clone();
  const verifyUrl = new URL("/auth/verify", url.origin);

  verifyUrl.searchParams.set("next", `${url.pathname}${url.search}`);

  return NextResponse.redirect(verifyUrl);
}

export const config = {
  matcher: [
    "/api/:path*",
    "/auth/verify",
    "/home/:path*",
    "/inbox/:path*",
    "/search/:path*",
    "/community/:path*",
    "/sessions/:path*",
    "/categories/:path*",
    "/scholar-verify/:path*",
    "/studio/:path*",
    "/admin/:path*",
    "/admin-console/:path*",
    "/library/:path*",
    "/notifications/:path*",
    "/profile/:path*",
    "/settings/:path*",
    "/feedback/:path*",
    "/scholar-os/:path*",
  ],
};
