// src/modules/gateway/filters/locale-rewrite-filter.ts
import { DEFAULT_LOCALE } from "@/src/modules/platform/domain/locale";
import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import type { EdgeContext } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * Paths that are not localized: the API surface, Next's own asset prefix, and every `(staff)` route
 * group subtree. §7.1 splits the app so that only the `(site)` group is locale-prefixed; this list
 * mirrors that boundary from the edge's side. It is a denylist rather than an allowlist because an
 * unknown public path must still be localized (fail toward the prefixed surface), and it collapses
 * into the lane manifest in Phase 2.
 */
const NON_LOCALIZED_PREFIXES = [
  "/api",
  "/_next",
  "/auth",
  "/admin",
  "/admin-console",
  "/scholar-os",
  "/studio",
];

function isNonLocalizedPath(pathname: string): boolean {
  return NON_LOCALIZED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Normalizes an unprefixed public path to the default locale (`cacheable-public-surface.md` §4.1,
 * §7.1). It **rewrites** rather than redirects, so the browser URL is unchanged and `/archive` and
 * `/en/archive` normalize to one path before the lane classifier, the cache key or the `x-ok-cache`
 * header ever see them — one resource, one cache entry, one render.
 *
 * It runs at order 40: after `authGate` (30), so it never changes the path the gate decides on, and
 * before the post filters, so everything downstream keys on the normalized path.
 */
export const localeRewriteFilter: EdgeFilter = {
  name: "localeRewrite",
  phase: "pre",
  order: 40,
  match: (ctx: EdgeContext) => {
    if (parseLocaleFromPath(ctx.pathname) !== null) return false;
    return !isNonLocalizedPath(ctx.pathname);
  },
  run(ctx: EdgeContext) {
    ctx.pathname = localizePath(DEFAULT_LOCALE, ctx.pathname);
  },
};
