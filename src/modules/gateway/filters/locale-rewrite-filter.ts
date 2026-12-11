import { DEFAULT_LOCALE } from "@/src/modules/platform/domain/locale";
import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
import { isNonLocalizedPath } from "@/src/modules/platform/domain/lane-manifest";

import type { EdgeContext } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * Normalizes an unprefixed public path to the default locale (`cacheable-public-surface.md` §4.1,
 * §7.1). It **rewrites** rather than redirects, so the browser URL is unchanged and `/archive` and
 * `/en/archive` normalize to one path before the lane classifier, the cache key or the `x-ok-cache`
 * header ever see them — one resource, one cache entry, one render.
 *
 * The non-localized set (the API surface, `/_next`, every `(staff)` subtree) comes from the lane
 * manifest (`platform/domain/lane-manifest.ts`), the same file the lane classifier reads — §10's
 * "the design and the gate read the same file". It is a denylist rather than an allowlist because an
 * unknown public path must still be localized (fail toward the prefixed surface).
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
