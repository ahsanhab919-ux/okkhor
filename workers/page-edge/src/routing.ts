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

  const locale = "/" + (pathname.split("/").filter(Boolean)[0] ?? "");
  if (pathname === `${locale}` || pathname === `${locale}/`) {
    return { kind: "redirect", to: `${locale}${env.HOME_PATH}` };
  }
  if (pathname === `${locale}/topics`) {
    return { kind: "redirect", to: `${locale}${env.MEMBER_TOPICS_PATH}` };
  }

  return { kind: "origin" };
}

export type RouteEnv = { HOME_PATH: string; MEMBER_TOPICS_PATH: string };
