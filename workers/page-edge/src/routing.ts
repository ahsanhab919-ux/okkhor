import { parseLocaleFromPath } from "@platform/locale-path";

/**
 * Personalization by routing (`cacheable-public-surface.md` §7.2). A request carrying the session
 * cookie is sent to the dynamic application; one without it is served the cached artifact. The
 * cookie is only *detected*, never validated — that stays a per-request origin decision.
 *
 * An RSC request (client-side navigation or prefetch) is *always* sent to origin: the delivery
 * artifact is the HTML document, and serving it to an RSC request breaks the router's flight decode
 * (`RSC: 1` / `Accept: text/x-component`). This is independent of the cookie.
 */
export type RoutingDecision = { kind: "serve-artifact" } | { kind: "redirect"; to: string } | { kind: "origin" };

export function decide(
  pathname: string,
  hasSessionCookie: boolean,
  env: RouteEnv,
  isRscRequest = false,
): RoutingDecision {
  if (isRscRequest) return { kind: "origin" };

  if (!hasSessionCookie) return { kind: "serve-artifact" };

  // The signed-in landing is the site root or a bare locale root; only those move to the member
  // home. The first segment is a locale **only when `parseLocaleFromPath` says so** — treating any
  // single segment as a locale redirected a signed-in `/archive` to `/archive/home`, which matched
  // the archive detail route and rendered the not-found page. An unrecognized root (e.g. `/archive`)
  // therefore falls through to origin, where the locale-rewrite filter localizes it as usual.
  const locale = parseLocaleFromPath(pathname);
  if (locale === null) {
    return pathname === "/" ? { kind: "redirect", to: env.HOME_PATH } : { kind: "origin" };
  }

  const prefix = `/${locale}`;
  if (pathname === prefix || pathname === `${prefix}/`) {
    return { kind: "redirect", to: `${prefix}${env.HOME_PATH}` };
  }
  if (pathname === `${prefix}/topics`) {
    return { kind: "redirect", to: `${prefix}${env.MEMBER_TOPICS_PATH}` };
  }

  return { kind: "origin" };
}

export type RouteEnv = { HOME_PATH: string; MEMBER_TOPICS_PATH: string };
