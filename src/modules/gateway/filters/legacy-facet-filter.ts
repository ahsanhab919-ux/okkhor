import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/** Query facet → the path segment it moved into (ADR-012 2b). Only these three move. */
const FACET_SEGMENTS: Record<string, { prefix: string; param: string }[]> = {
  "/archive": [
    { prefix: "tag", param: "tag" },
    { prefix: "discipline", param: "discipline" },
  ],
  "/learning": [{ prefix: "", param: "level" }],
};

/**
 * Legacy IA path consolidations (`cacheable-public-surface.md` §4.1: *"the edge canonicalizes"*).
 * `/content` and `/episodes` were both second public catalogues; IA consolidation (A9) made
 * `/archive` the one canonical surface. The old query is forwarded, so a bookmarked faceted link
 * still lands on the right view. Only the two index paths are mapped: `/episodes/{id}` resolves an
 * episode id, so its deep-link shim stays in the app (`app/(site)/[locale]/episodes/[id]/page.tsx`).
 */
const LEGACY_PATH_TARGETS: Record<string, string> = {
  "/content": "/archive",
  "/episodes": "/archive",
};

function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

/** The locale prefix of a pathname (`/en`), or `""` for an unprefixed one. */
function localeBase(pathname: string): string {
  const locale = parseLocaleFromPath(pathname);

  return locale === null ? "" : `/${locale}`;
}

function redirect(target: string, origin: string, status: number): EdgeOutcome {
  return { kind: "respond", response: { status, redirectTo: new URL(target, origin).toString() } };
}

/**
 * Redirects a legacy URL to its canonical form — the IA path consolidations (`/content` →
 * `/archive`) and the facet query params that moved into the path (`?tag`/`?discipline` on
 * `/archive`, `?level` on `/learning`, ADR-012 2b). One allowlisted filter owns every legacy redirect,
 * so there is no second middleware. It runs at order 45 — after the locale rewrite (40) — so it reads
 * an already-localized path, and it strips the locale before matching so it is correct either way.
 */
export const legacyFacetFilter: EdgeFilter = {
  name: "legacyFacet",
  phase: "pre",
  order: 45,
  match: (ctx: EdgeContext) => {
    const path = stripLocale(ctx.pathname);
    if (LEGACY_PATH_TARGETS[path]) return true;
    if (ctx.search === "") return false;

    return (FACET_SEGMENTS[path] ?? []).some((facet) =>
      new URLSearchParams(ctx.search).has(facet.param),
    );
  },
  run(ctx: EdgeContext): EdgeOutcome | void {
    const path = stripLocale(ctx.pathname);
    const base = localeBase(ctx.pathname);
    const params = new URLSearchParams(ctx.search);

    const legacyTarget = LEGACY_PATH_TARGETS[path];
    if (legacyTarget) {
      const rest = params.toString();

      return redirect(`${base}${legacyTarget}${rest ? `?${rest}` : ""}`, ctx.origin, 308);
    }

    for (const facet of FACET_SEGMENTS[path] ?? []) {
      const value = params.get(facet.param);
      if (!value) continue;

      params.delete(facet.param);
      const tail = facet.prefix === "" ? "" : `/${facet.prefix}`;
      const target = `${base}${path}${tail}/${encodeURIComponent(value)}`;
      const rest = params.toString();

      return redirect(`${target}${rest ? `?${rest}` : ""}`, ctx.origin, 307);
    }
  },
};
