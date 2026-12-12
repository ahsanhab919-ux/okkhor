// src/modules/gateway/filters/auth-gate-filter.ts
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { LOCALE_COOKIE } from "@/src/modules/platform/domain/locale";
import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * The sections behind the access-token → email-verified → admin gates (SP4 §6.1, D-9). Moved verbatim
 * from middleware.ts (L19–36).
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

/** Drops a leading locale segment, so `/en/home` and `/home` gate identically. */
function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

function isProtectedPath(pathname: string): boolean {
  const path = stripLocale(pathname);

  if (path === "/auth/verify" || path.startsWith("/auth/verify/")) {
    return true;
  }

  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/** Reads one cookie value out of a raw `Cookie` header (the pipeline's framework-free view). */
function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }

  return undefined;
}

/** A top-level navigation that arrived from another site (2d §6.6) — its Strict cookies are absent. */
function isCrossSiteNavigation(ctx: EdgeContext): boolean {
  return ctx.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site";
}

/**
 * Carries the requested locale across the auth redirect (`frontend-audit` Q3). The `(staff)` tree —
 * and its `/auth` sign-in surface — carries no locale in its path, so it renders from the
 * `okkhor_locale` cookie (`app/i18n-cookie.ts`); a locale-prefixed gated path (`/bn/community`)
 * therefore has to write its locale into that cookie, or the sign-in chrome falls back to the
 * default `en` and `lang="en"`. Returns `undefined` for an unprefixed path, so the visitor's
 * existing language choice is left untouched. The attributes mirror `setLocaleAction`.
 */
function localeCookieHeader(pathname: string): string | undefined {
  const locale = parseLocaleFromPath(pathname);
  if (locale === null) return undefined;

  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`;
}

function redirectToAuth(ctx: EdgeContext): EdgeOutcome {
  const next = `${ctx.pathname}${ctx.search}`;
  const localeCookie = localeCookieHeader(ctx.pathname);

  // With `SameSite=Strict` on every auth cookie, a top-level cross-site deep link arrives without
  // them. Route it through the same-site bounce hop so the follow-up navigation presents the cookie;
  // `/auth/bounce` is not a protected path, so the catch-all matcher passes it through and it cannot
  // loop (2d §6.6, SP4 §6.1).
  if (isCrossSiteNavigation(ctx)) {
    const bounceUrl = new URL("/auth/bounce", ctx.origin);
    bounceUrl.searchParams.set("next", next);
    return respondWithRedirect(bounceUrl, localeCookie);
  }

  const authUrl = new URL("/auth", ctx.origin);
  authUrl.searchParams.set("next", next);

  return respondWithRedirect(authUrl, localeCookie);
}

function redirectToVerify(ctx: EdgeContext): EdgeOutcome {
  const verifyUrl = new URL("/auth/verify", ctx.origin);
  verifyUrl.searchParams.set("next", `${ctx.pathname}${ctx.search}`);

  return respondWithRedirect(verifyUrl, localeCookieHeader(ctx.pathname));
}

function respondWithRedirect(url: URL, setCookie?: string): EdgeOutcome {
  return {
    kind: "respond",
    response: {
      status: 307,
      redirectTo: url.toString(),
      ...(setCookie ? { headers: { "Set-Cookie": setCookie } } : {}),
    },
  };
}

/** The access-token → email-verified → admin gate for document routes (middleware.ts L178–232). */
export const authGateFilter: EdgeFilter = {
  name: "authGate",
  phase: "pre",
  order: 30,
  match: (ctx) => isProtectedPath(ctx.pathname),
  async run(ctx) {
    const accessToken = readCookie(ctx.headers.get("cookie"), ACCESS_TOKEN_COOKIE);

    if (!accessToken) {
      return redirectToAuth(ctx);
    }

    try {
      const claims = await verifyAccessTokenEdge(accessToken);
      const isVerifyArea = ctx.pathname === "/auth/verify" || ctx.pathname.startsWith("/auth/verify/");

      // The gate: an unproven email is confined to the verify screen. The verify screen itself is
      // exempt, so the redirect cannot loop (2b §6.5).
      if (!claims.emailVerified && !isVerifyArea) {
        return redirectToVerify(ctx);
      }

      // The edge sees the JWT only — no revocation check. A token minted before a role grant lacks
      // `admin` for up to the 15-minute access-token TTL; the server-side gate stays authoritative.
      const path = stripLocale(ctx.pathname);
      const isAdminArea =
        path === "/admin" ||
        path.startsWith("/admin/") ||
        path === "/admin-console" ||
        path.startsWith("/admin-console/");

      if (isAdminArea && !(claims.aud === "member" && claims.roles.includes("admin"))) {
        return redirectToAuth(ctx);
      }

      return undefined;
    } catch {
      return redirectToAuth(ctx);
    }
  },
};
