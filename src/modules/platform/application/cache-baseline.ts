import {
  CACHE_STATUS_HEADER,
  parseCacheStatus,
  type ParsedCacheStatus,
} from "../domain/cache-status";

/** One captured response: its route, status, time-to-first-byte, and the lane header it carried. */
export type BaselineSample = {
  path: string;
  status: number;
  ttfbMs: number;
  cache: ParsedCacheStatus | null;
};

export type BaselineReport = {
  capturedAt: string;
  samples: BaselineSample[];
  byLane: Record<string, number>;
};

/** The minimal response shape the capture needs, so a test can inject a fake without a server. */
export type BaselineFetchResponse = {
  status: number;
  headers: { get(name: string): string | null };
};

export type BaselineFetch = (url: string) => Promise<BaselineFetchResponse>;

/** The public routes the Phase 0 baseline covers — one entry per lane plus the dynamic default. */
export const BASELINE_ROUTES: readonly string[] = [
  "/",
  "/archive",
  "/learning",
  "/topics",
  "/scholars",
  "/content/demo",
  "/u/demo",
  "/tags/demo",
  "/categories/demo",
  "/account/preferences",
];

/** Tallies the captured samples by lane; a sample with no parsed header counts as `unknown`. */
export function buildBaselineReport(
  samples: readonly BaselineSample[],
  capturedAt: string,
): BaselineReport {
  const byLane: Record<string, number> = {};

  for (const sample of samples) {
    const lane = sample.cache?.lane ?? "unknown";
    byLane[lane] = (byLane[lane] ?? 0) + 1;
  }

  return { capturedAt, samples: [...samples], byLane };
}

/** Requests each route in turn and records its status, TTFB and parsed `x-ok-cache` header. */
export async function collectBaseline(
  baseUrl: string,
  routes: readonly string[],
  fetchImpl: BaselineFetch,
  now: () => number = Date.now,
): Promise<BaselineSample[]> {
  const samples: BaselineSample[] = [];

  for (const route of routes) {
    const startedAt = now();
    const response = await fetchImpl(new URL(route, baseUrl).toString());
    const ttfbMs = now() - startedAt;

    samples.push({
      path: route,
      status: response.status,
      ttfbMs,
      cache: parseCacheStatus(response.headers.get(CACHE_STATUS_HEADER)),
    });
  }

  return samples;
}
