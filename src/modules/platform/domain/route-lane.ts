import type { CacheLane } from "./cache-status";
import { laneForPath } from "./lane-manifest";
import { parseLocaleFromPath } from "./locale-path";

/**
 * Classifies a public pathname into its delivery lane (`cacheable-public-surface.md` §6, the table
 * ADR-012 classifies routes by). The table itself is the lane manifest (`lane-manifest.ts`) — the one
 * file the design and the rendering gate both read (§10).
 *
 * An unlisted path resolves to Lane D — never cached — so a route added without a lane assignment
 * fails safe rather than being cached incorrectly.
 *
 * The path is locale-stripped first, so `/en/archive` and `/archive` classify identically: the edge
 * rewrites unprefixed public paths to the default locale before this runs, and the manifest's
 * patterns are unprefixed.
 */

/** Drops a leading locale segment, so `/en/archive` classifies like `/archive`. */
function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

export function classifyLane(pathname: string): CacheLane {
  return laneForPath(stripLocale(pathname));
}
