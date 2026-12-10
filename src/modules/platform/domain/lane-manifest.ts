import type { CacheLane } from "./cache-status";
import manifest from "./lane-manifest.json";

/**
 * The authoritative lane manifest (`cacheable-public-surface.md` §6, §10).
 *
 * §10 asks for one file "the design and the gate read" so the lanes cannot drift from review memory:
 * the lane classifier (`route-lane.ts`) and the edge's locale filter (`locale-rewrite-filter.ts`) both
 * import it here, and `scripts/check-rendering.mjs` reads `lane-manifest.json` directly. The table
 * replaces the two hard-coded prefix lists Phase 1 left behind — this file supersedes both.
 */

export type LaneMatch = "exact" | "subtree";

export type LaneManifestEntry = {
  /** A locale-stripped path. `exact` matches it alone; `subtree` matches it and everything under it. */
  pattern: string;
  match: LaneMatch;
  lane: CacheLane;
};

type LaneManifestFile = {
  defaultLane: CacheLane;
  lanes: LaneManifestEntry[];
  nonLocalizedPrefixes: string[];
};

const file = manifest as LaneManifestFile;

/** The lane an unlisted path resolves to: D — never cached — so a new route fails safe. */
export const DEFAULT_LANE: CacheLane = file.defaultLane;

export const LANE_MANIFEST: readonly LaneManifestEntry[] = file.lanes;

/**
 * Prefixes the edge never localizes: the API surface, Next's own asset prefix, and every `(staff)`
 * route-group subtree. §7.1 splits the app so that only the `(site)` group is locale-prefixed; this
 * list mirrors that boundary from the edge's side. It is a denylist rather than an allowlist because
 * an unknown public path must still be localized (fail toward the prefixed surface).
 */
export const NON_LOCALIZED_PREFIXES: readonly string[] = file.nonLocalizedPrefixes;

function isAtOrUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Resolves a **locale-stripped** pathname to its lane, first match wins. The order of `lanes` is the
 * precedence, exactly as the branches it replaced were ordered.
 */
export function laneForPath(pathname: string): CacheLane {
  for (const entry of LANE_MANIFEST) {
    const hit =
      entry.match === "exact" ? pathname === entry.pattern : isAtOrUnder(pathname, entry.pattern);
    if (hit) return entry.lane;
  }

  return DEFAULT_LANE;
}

/** Whether `pathname` is on the non-localized surface (the `(staff)` group, the API, `/_next`). */
export function isNonLocalizedPath(pathname: string): boolean {
  return NON_LOCALIZED_PREFIXES.some((prefix) => isAtOrUnder(pathname, prefix));
}
