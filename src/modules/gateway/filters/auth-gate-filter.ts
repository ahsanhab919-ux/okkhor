// src/modules/gateway/filters/auth-gate-filter.ts
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import type { AccessClaims, AccountKind } from "@/src/modules/identity/domain/auth-types";
import { LOCALE_COOKIE } from "@/src/modules/platform/domain/locale";
import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
import { readCookie } from "../domain/cookie";
import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * The sections behind the access-token → email-verified → audience gates (SP4 §6.1, D-9). Moved
 * verbatim from middleware.ts (L19–36); `/owner` joins the list with the owner console — it was never
 * a member path (spec §4.2, §4.5).
 *
 * Two *reading* surfaces are deliberately absent. `/community` (with `/categories`) is view-open so an
 * anonymous visitor can browse discussions. `/scholar-verify` is view-open so a guest can read the
 * request-access page and its sign-in gate card. The write actions on both stay gated independently at
 * the API edge — `resolveCommunityActor` and `resolveVerificationActor` each reject a missing session
 * (401) — so only posting, commenting, voting, saving, and submitting an application require a login.
 */
const PROTECTED_PATH_PREFIXES = [
  "/home",
  "/inbox",
  "/search",
  "/sessions",
  "/studio",
  "/admin",
  "/admin-console",
  "/owner",
  "/library",
  "/notifications",
  "/profile",
  "/settings",
  "/feedback",
  "/scholar-os",
];

/** The two staff areas. They differ only in tier, so one list carries both. */
const STAFF_AREA_PREFIXES = ["/admin", "/admin-console"];

const MEMBER_HOME = "/home";
const ADMIN_HOME = "/admin-console";
const OWNER_HOME = "/owner";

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

function redirectToAuth(ctx: EdgeContext, required?: RequiredAudience): EdgeOutcome {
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

  const portalPath =
    required?.ownerOnly === true
      ? "/auth/owner"
      : required?.aud === "staff"
        ? "/auth/admin"
        : "/auth";
  const authUrl = new URL(portalPath, ctx.origin);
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

/**
 * The audience a protected path requires (spec §4.2). Three areas, in this precedence: the owner
 * console (staff, and `staffTier:"owner"`), the two staff areas (staff), and everything else — the
 * member surface. `/scholar-os` and `/scholar-verify` sit in that last group deliberately: the owner
 * and the admins are not creators, so a staff session is bounced from them (spec §5).
 */
type RequiredAudience = { aud: AccountKind; ownerOnly?: true };

function requiredAudience(path: string): RequiredAudience {
  if (path === OWNER_HOME || path.startsWith(`${OWNER_HOME}/`)) {
    return { aud: "staff", ownerOnly: true };
  }

  if (STAFF_AREA_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return { aud: "staff" };
  }

  return { aud: "member" };
}

/**
 * Does this principal's audience satisfy the area? The audience is stamped at mint, so unlike a scope
 * it cannot change within a token's life — which is what lets the edge decide it without a lookup.
 */
function admits(claims: AccessClaims, required: RequiredAudience): boolean {
  if (required.aud === "staff") {
    return claims.aud === "staff" && (required.ownerOnly !== true || claims.staffTier === "owner");
  }

  return claims.aud === "member";
}

/**
 * Where a session belongs, by audience: a member to `/home` (locale-prefixed when the blocked path
 * was), an admin to the console, the owner to `/owner`. This is the destination for a wrong-area visit
 * — sending it to `/auth` would offer a sign-in screen the session cannot use, and the member surface
 * would bounce a staff session back (spec §4.2).
 */
function homeFor(claims: AccessClaims, blockedPath: string): string {
  if (claims.aud === "staff") {
    return claims.staffTier === "owner" ? OWNER_HOME : ADMIN_HOME;
  }

  const locale = parseLocaleFromPath(blockedPath);

  return locale === null ? MEMBER_HOME : `/${locale}${MEMBER_HOME}`;
}

/** Sends a signed-in session to the area its audience owns. No cookie: the locale is already set. */
function redirectHome(ctx: EdgeContext, home: string): EdgeOutcome {
  return respondWithRedirect(new URL(home, ctx.origin));
}

/** The access-token → email-verified → audience gate for document routes (middleware.ts L178–232). */
export const authGateFilter: EdgeFilter = {
  name: "authGate",
  phase: "pre",
  order: 30,
  match: (ctx) => isProtectedPath(ctx.pathname),
  async run(ctx) {
    const path = stripLocale(ctx.pathname);
    const required = requiredAudience(path);

    // The owner session writes a distinct cookie class from members and admins (spec §4.3, §4.5).
    // On any staff path (`/owner`, `/admin-console`, `/admin`) prefer the owner cookie first and
    // fall back to the member/admin cookie if the first fails verification or admission, so an
    // owner who also holds a member session in the same browser is admitted to `/admin-console`
    // without being bounced to `/home`. Member paths prefer the member cookie first and fall back
    // to the owner cookie. `admits` stays the final authority on every verified token.
    const cookieHeader = ctx.headers.get("cookie");
    const ownerToken = readCookie(cookieHeader, OWNER_ACCESS_TOKEN_COOKIE);
    const memberToken = readCookie(cookieHeader, ACCESS_TOKEN_COOKIE);
    const candidates = (
      required.aud === "staff" ? [ownerToken, memberToken] : [memberToken, ownerToken]
    ).filter((token, index, list): token is string => Boolean(token) && list.indexOf(token) === index);

    if (candidates.length === 0) {
      return redirectToAuth(ctx, required);
    }

    const isVerifyArea = ctx.pathname === "/auth/verify" || ctx.pathname.startsWith("/auth/verify/");
    let fallbackClaims: AccessClaims | undefined;

    for (const token of candidates) {
      try {
        const claims = await verifyAccessTokenEdge(token);

        if (admits(claims, required)) {
          // The gate: an unproven email is confined to the verify screen. The verify screen itself
          // is exempt, so the redirect cannot loop (2b §6.5).
          if (!claims.emailVerified && !isVerifyArea) {
            return redirectToVerify(ctx);
          }

          return undefined;
        }

        fallbackClaims ??= claims;
      } catch {
        // Try the next cookie class before concluding the visitor is signed out.
      }
    }

    if (fallbackClaims) {
      if (!fallbackClaims.emailVerified && !isVerifyArea) {
        return redirectToVerify(ctx);
      }

      // The edge sees the JWT only. The audience is the one decision it can make outright: `aud` is
      // stamped at mint and cannot change during a token's life. A *scope* can be revoked inside the
      // access-token TTL, so the edge deliberately does not consult it — the server-side scope checks
      // stay authoritative (ADR-011).
      return redirectHome(ctx, homeFor(fallbackClaims, ctx.pathname));
    }

    return redirectToAuth(ctx, required);
  },
};
