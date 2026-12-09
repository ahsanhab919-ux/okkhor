/**
 * The `x-ok-cache` observability primitive (`cacheable-public-surface.md` §9).
 *
 * Every HTML response names the delivery lane it belongs to, the cache status the edge observed,
 * and the surrogate keys the response holds. It is a pure formatter with its inverse so the edge
 * filter, the baseline capture, and any future operator tooling share one grammar for the header.
 */

/** The delivery lanes (`cacheable-public-surface.md` §6). */
export const CACHE_LANES = ["A", "B", "C", "D", "media"] as const;

export type CacheLane = (typeof CACHE_LANES)[number];

/** The cache statuses the edge reports (`cacheable-public-surface.md` §9). */
export const CACHE_STATUSES = ["HIT", "MISS", "STALE", "REVALIDATED", "BYPASS"] as const;

export type CacheStatus = (typeof CACHE_STATUSES)[number];

export const CACHE_STATUS_HEADER = "x-ok-cache";

export type CacheStatusInput = {
  lane: CacheLane;
  status: CacheStatus;
  surrogateKeys?: readonly string[];
  bypassReason?: string;
};

export function isCacheLane(value: unknown): value is CacheLane {
  return typeof value === "string" && (CACHE_LANES as readonly string[]).includes(value);
}

export function isCacheStatus(value: unknown): value is CacheStatus {
  return typeof value === "string" && (CACHE_STATUSES as readonly string[]).includes(value);
}

/** Renders `"<lane>; <status>[; keys=<k1,k2>][; reason=<reason>]"`; keys are sorted and de-duplicated. */
export function formatCacheStatus(input: CacheStatusInput): string {
  const keys = [...new Set(input.surrogateKeys ?? [])].sort();
  const parts: string[] = [input.lane, input.status];

  if (keys.length > 0) {
    parts.push(`keys=${keys.join(",")}`);
  }

  if (input.bypassReason) {
    parts.push(`reason=${input.bypassReason}`);
  }

  return parts.join("; ");
}

export type ParsedCacheStatus = {
  lane: CacheLane;
  status: CacheStatus;
  surrogateKeys: string[];
  bypassReason?: string;
};

/** Parses a header value written by `formatCacheStatus`; returns `null` for a missing or malformed value. */
export function parseCacheStatus(value: string | null | undefined): ParsedCacheStatus | null {
  if (!value) {
    return null;
  }

  const segments = value
    .split(";")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  const [lane, status, ...rest] = segments;

  if (!isCacheLane(lane) || !isCacheStatus(status)) {
    return null;
  }

  let surrogateKeys: string[] = [];
  let bypassReason: string | undefined;

  for (const segment of rest) {
    if (segment.startsWith("keys=")) {
      surrogateKeys = segment
        .slice("keys=".length)
        .split(",")
        .filter((key) => key.length > 0);
    } else if (segment.startsWith("reason=")) {
      bypassReason = segment.slice("reason=".length);
    }
  }

  return bypassReason === undefined
    ? { lane, status, surrogateKeys }
    : { lane, status, surrogateKeys, bypassReason };
}
