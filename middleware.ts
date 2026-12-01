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
    await verifyAccessTokenEdge(accessToken);

    return NextResponse.next();
  } catch {
    return redirectToAuth(request);
  }
}

function redirectToAuth(request: NextRequest) {
  const url = request.nextUrl.clone();
  const authUrl = new URL("/auth", url.origin);

  authUrl.searchParams.set("next", `${url.pathname}${url.search}`);

  return NextResponse.redirect(authUrl);
}

export const config = {
  matcher: [
    "/api/:path*",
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
