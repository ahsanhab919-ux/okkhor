import type { CacheLane } from "./cache-status";

/**
 * Classifies a public pathname into its delivery lane (`cacheable-public-surface.md` §6, the same
 * table ADR-012 classifies routes by).
 *
 * It is a static prefix table rather than a runtime heuristic. An unlisted path resolves to Lane D —
 * never cached — so a route added without a lane assignment fails safe rather than being cached
 * incorrectly. Phase 2's lane manifest becomes the authoritative version of this table; this seed
 * carries the documented lanes only.
 */

function isAtOrUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function classifyLane(pathname: string): CacheLane {
  if (pathname === "/") {
    return "B";
  }

  if (
    pathname === "/topics" ||
    isAtOrUnder(pathname, "/content") ||
    isAtOrUnder(pathname, "/u")
  ) {
    return "B";
  }

  if (
    pathname === "/scholars" ||
    isAtOrUnder(pathname, "/tags") ||
    isAtOrUnder(pathname, "/categories")
  ) {
    return "A";
  }

  if (pathname === "/archive" || pathname === "/learning") {
    return "C";
  }

  return "D";
}
