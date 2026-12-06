import { NextRequest, NextResponse } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { REQUEST_ID_HEADER } from "@/src/shared/http/request-id";
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
} from "@/src/modules/platform/domain/content-security-policy";

const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The sections behind the access-token → email-verified → admin gates (SP4 §6.1, D-9). This is the
 * old matcher minus `/api/:path*`; it is a handler constant now because the matcher itself is a
 * catch-all (the middleware must see every document route to attach the CSP).
 */
const PROTECTED_PATH_PREFIXES = [
  "/home",
  "/inbox",
  "/search",
  "/community",
  "/sessions",
  "/categories",
  "/scholar-verify",
  "/studio",
  "/admin",
  "/admin-console",
  "/library",
  "/notifications",
  "/profile",
  "/settings",
  "/feedback",
  "/scholar-os",
];

/** Health probes must reach the app even without an edge IP (SP4 §6.4, D-5). */
const HEALTH_PATHS = new Set(["/api/health", "/api/health/ready"]);

/** Endpoints that legitimately POST without browser provenance (SP4 §6.3, D-4). */
const CSRF_EXEMPT_PREFIXES = ["/api/payments/webhooks/"];
const CSRF_EXEMPT_EXACT = new Set(["/api/csp-report"]);

function isProtectedPath(pathname: string): boolean {
  if (pathname === "/auth/verify" || pathname.startsWith("/auth/verify/")) {
    return true;
  }

  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isCsrfExempt(pathname: string): boolean {
  return (
    CSRF_EXEMPT_EXACT.has(pathname) ||
    CSRF_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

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

/** The edge-injected client IP; empty when the request never traversed the trusted edge (SP4 §6.4). */
function edgeClientIp(request: NextRequest): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "";
}

function csrfForbidden(message: string, requestId: string): NextResponse {
  return NextResponse.json(
    { error: { code: "CSRF_FORBIDDEN", message, requestId } },
    { status: 403 },
  );
}

function validateCsrf(
  request: NextRequest,
  pathname: string,
  requestId: string,
): NextResponse | null {
  if (SAFE_HTTP_METHODS.has(request.method.toUpperCase())) {
    return null;
  }

  if (isCsrfExempt(pathname)) {
    return null;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return csrfForbidden("Cross-site state-changing requests are not allowed.", requestId);
  }

  const originOrReferer =
    request.headers.get("origin")?.trim() || request.headers.get("referer")?.trim();

  if (originOrReferer) {
    try {
      const sourceHost = new URL(originOrReferer).host.toLowerCase();

      if (sourceHost !== resolveExpectedHost(request)) {
        return csrfForbidden("Origin mismatch on state-changing request.", requestId);
      }
    } catch {
      return csrfForbidden("Invalid origin header on state-changing request.", requestId);
    }
  } else if (process.env.NODE_ENV === "production" && (!secFetchSite || secFetchSite === "none")) {
    // L2 (SP4 §6.3, D-3): production denies a state-changing request with no browser provenance at
    // all. The provenance-less, allow-listed endpoints returned above.
    return csrfForbidden("Missing request provenance on state-changing request.", requestId);
  }

  return null;
}

function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const nonce = createNonce();
  const requestId = crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // Mint the correlation id here (overwriting any client-supplied value) so every handler and every
  // error envelope in this request reports the same id, and echo it on the response below.
  requestHeaders.set(REQUEST_ID_HEADER, requestId);

  const passThrough = () => NextResponse.next({ request: { headers: requestHeaders } });

  let response: NextResponse;

  if (
    process.env.NODE_ENV === "production" &&
    !HEALTH_PATHS.has(pathname) &&
    !edgeClientIp(request)
  ) {
    // L3 (SP4 §6.4, D-5): production sits behind Cloudflare, which always sets an edge IP; a request
    // without one did not traverse the edge. Health probes are exempt.
    response = NextResponse.json(
      {
        error: {
          code: "EDGE_UNTRUSTED",
          message: "Request did not arrive through the trusted edge.",
          requestId,
        },
      },
      { status: 403 },
    );
  } else if (pathname.startsWith("/api/")) {
    response = validateCsrf(request, pathname, requestId) ?? passThrough();
  } else if (isProtectedPath(pathname)) {
    response = await runAuthGate(request, passThrough);
  } else {
    response = passThrough();
  }

  response.headers.set(REQUEST_ID_HEADER, requestId);

  const mode = resolveCspMode();

  if (mode !== "off") {
    response.headers.set(contentSecurityPolicyHeaderName(mode), buildContentSecurityPolicy(nonce));
  }

  return response;
}

async function runAuthGate(
  request: NextRequest,
  passThrough: () => NextResponse,
): Promise<NextResponse> {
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

    return passThrough();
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
  // `/auth/bounce` is not a protected path, so the catch-all matcher passes it through and it cannot
  // loop (2d §6.6, SP4 §6.1).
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
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt|woff|woff2)$).*)",
  ],
};
