import type { CacheLane } from "./cache-status";
import { parseLocaleFromPath } from "./locale-path";

/**
 * Classifies a public pathname into its delivery lane (`cacheable-public-surface.md` §6, the same
 * table ADR-012 classifies routes by).
 *
 * It is a static prefix table rather than a runtime heuristic. An unlisted path resolves to Lane D —
 * never cached — so a route added without a lane assignment fails safe rather than being cached
 * incorrectly. Phase 2's lane manifest becomes the authoritative version of this table; this seed
 * carries the documented lanes only.
 *
 * The path is locale-stripped first, so `/en/archive` and `/archive` classify identically: the edge
 * rewrites unprefixed public paths to the default locale before this runs, and the table's prefixes
 * are unprefixed.
 */

/** Drops a leading locale segment, so `/en/archive` classifies like `/archive`. */
function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

function isAtOrUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function classifyLane(pathname: string): CacheLane {
  const path = stripLocale(pathname);

  if (path === "/") {
    return "B";
  }

  if (path === "/topics" || isAtOrUnder(path, "/content") || isAtOrUnder(path, "/u")) {
    return "B";
  }

  if (path === "/scholars" || isAtOrUnder(path, "/tags") || isAtOrUnder(path, "/categories")) {
    return "A";
  }

  if (path === "/archive" || path === "/learning") {
    return "C";
  }

  return "D";
}
