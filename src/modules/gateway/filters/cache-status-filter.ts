import {
  CACHE_STATUS_HEADER,
  formatCacheStatus,
  isCacheLane,
  isCacheStatus,
} from "@/src/modules/platform/domain/cache-status";
import { classifyLane } from "@/src/modules/platform/domain/route-lane";

import type { EdgeFilter } from "../domain/edge-filter";

/**
 * Stamps the `x-ok-cache` observability header on every HTML response
 * (`cacheable-public-surface.md` §9).
 *
 * Phase 0 ships no cache, so the status is derived: a Lane D route reports BYPASS (never cached) and
 * every other lane reports MISS until the cache exists in Phase 3. A later filter that knows the
 * real status sets `ctx.meta.cacheStatus` first and this filter defers to it. API responses are
 * excluded — the lane taxonomy describes page delivery, not the JSON surface.
 */
export const cacheStatusFilter: EdgeFilter = {
  name: "cacheStatus",
  phase: "post",
  order: 150,
  match: (ctx) => !ctx.pathname.startsWith("/api/"),
  run(ctx) {
    const override = ctx.meta.cacheStatus as
      | { lane?: unknown; status?: unknown; bypassReason?: string }
      | undefined;

    const lane = override && isCacheLane(override.lane) ? override.lane : classifyLane(ctx.pathname);
    const status =
      override && isCacheStatus(override.status) ? override.status : lane === "D" ? "BYPASS" : "MISS";
    const bypassReason = status === "BYPASS" ? (override?.bypassReason ?? "uncacheable-lane") : undefined;

    ctx.responseHeaders[CACHE_STATUS_HEADER] = formatCacheStatus({ lane, status, bypassReason });
  },
};
