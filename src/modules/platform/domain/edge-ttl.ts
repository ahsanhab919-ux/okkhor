import type { CacheLane } from "./cache-status";

/**
 * The edge freshness a lane's responses carry (`cacheable-public-surface.md` §6, §5.3). `null` means
 * the lane is never edge-cached, and the Worker answers it by proxying to origin.
 */
export type EdgeTtl = { sMaxAge: number; staleWhileRevalidate: number };

export const LANE_EDGE_TTL: Readonly<Record<CacheLane, EdgeTtl | null>> = {
  A: { sMaxAge: 3600, staleWhileRevalidate: 86400 },
  B: { sMaxAge: 3600, staleWhileRevalidate: 86400 },
  C: { sMaxAge: 60, staleWhileRevalidate: 300 },
  D: null,
  media: { sMaxAge: 31536000, staleWhileRevalidate: 0 },
};

/**
 * The `Cache-Control` an edge-cached response carries. §6.2 requires the SWR window, because it is
 * what lets the edge serve a stale shell while a revalidation is in flight rather than stampeding.
 * `Vary` is limited to encoding (§4.1, ADR-012 rollout item 3) and is set by the Worker, not here.
 */
export function edgeCacheControl(lane: CacheLane): string | undefined {
  const ttl = LANE_EDGE_TTL[lane];
  if (!ttl) return undefined;

  return `public, s-maxage=${ttl.sMaxAge}, stale-while-revalidate=${ttl.staleWhileRevalidate}`;
}
