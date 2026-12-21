// src/modules/gateway/filters/session-refresh-filter.ts
import {
  ACCESS_TOKEN_COOKIE,
  AUTH_HOP_COOKIE,
  AUTH_HOP_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { authHopCookieHeader, readCookie } from "../domain/cookie";
import type { EdgeFilter } from "../domain/edge-filter";

/** The route that rotates the pair. The browser sends `okkhor_refresh` here and nowhere else. */
const REFRESH_PATH = "/api/auth/refresh";

/**
 * True for a top-level document navigation. The hop is a *navigation* remedy — it exists so a member
 * who returns after the 15-minute access window lands on the page they asked for instead of a sign-in
 * screen — so RSC payload fetches, island fetches and asset requests are all left alone; each of
 * those heals itself client-side (`fetchWithSession`).
 */
function isDocumentNavigation(headers: ReadonlyMap<string, string>): boolean {
  return headers.get("sec-fetch-dest")?.toLowerCase() === "document";
}

/**
 * The silent refresh hop (`cacheable-public-surface.md` §7.2). The access token lives 15 minutes; the
 * refresh token lives 7 days but is scoped to `/api/auth`, so the browser never presents it on an
 * ordinary page request and neither the edge nor a server component can rotate the pair. What is left
 * is a *redirect*: when a navigation arrives carrying an access token the edge can no longer verify,
 * send it through `/api/auth/refresh?next=…` — the one URL where the refresh cookie *is* sent — which
 * rotates the pair and 307s back. Before this filter the only remedy was the sign-in screen, so a
 * member with a live refresh token was still bounced to `/auth` every time the access window lapsed.
 *
 * It runs *before* the auth gate (order 25) so it can heal the session the gate would otherwise
 * reject. It deliberately does not verify twice for nothing: a token that still verifies falls
 * straight through, and the gate makes the audience decision as before.
 */
export const sessionRefreshFilter: EdgeFilter = {
  name: "sessionRefresh",
  phase: "pre",
  order: 25,
  match: (ctx) => {
    if (ctx.method !== "GET") return false;
    if (!isDocumentNavigation(ctx.headers)) return false;
    // `/api/*` has its own handlers and `/auth*` is where a failed hop lands — matching either would
    // make the hop recurse into itself.
    if (ctx.pathname.startsWith("/api/") || ctx.pathname.startsWith("/auth")) return false;

    const cookieHeader = ctx.headers.get("cookie");
    // A guest has no access cookie and therefore nothing to rotate.
    if (!readCookie(cookieHeader, ACCESS_TOKEN_COOKIE)) return false;
    // One hop per navigation: the marker the hop itself sets, so an access token the edge keeps
    // rejecting cannot loop the browser.
    if (readCookie(cookieHeader, AUTH_HOP_COOKIE)) return false;

    return true;
  },
  async run(ctx) {
    const accessToken = readCookie(ctx.headers.get("cookie"), ACCESS_TOKEN_COOKIE);
    if (!accessToken) return undefined;

    try {
      await verifyAccessTokenEdge(accessToken);
      return undefined;
    } catch {
      // Expired or unverifiable: fall through to the hop rather than let the gate bounce to `/auth`.
    }

    const url = new URL(REFRESH_PATH, ctx.origin);
    url.searchParams.set("next", `${ctx.pathname}${ctx.search}`);

    return {
      kind: "respond",
      response: {
        status: 307,
        redirectTo: url.toString(),
        headers: { "Set-Cookie": authHopCookieHeader(AUTH_HOP_COOKIE, AUTH_HOP_MAX_AGE_SECONDS) },
      },
    };
  },
};
