/**
 * The name of the session cookie the application issues and the page edge detects
 * (`cacheable-public-surface.md` §7.2). It is defined once, here, because both sides must agree
 * exactly: the app writes the cookie and the Worker routes any request that carries it to the dynamic
 * origin instead of serving the cached anonymous artifact. Two hand-written copies did drift — the
 * Worker looked for a name the app never set — which silently disabled personalization-by-routing, so
 * the shared constant is what keeps them from drifting again (the reason `@platform` exists).
 */
export const SESSION_COOKIE_NAME = "okkhor_access";
