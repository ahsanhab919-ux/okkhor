# Plan: Cacheable public surface — Phase 0 instrumentation

Source: [cacheable-public-surface.md](../architecture/cacheable-public-surface.md) (Phase 0 of the Phase 0–6 rollout in §11; decision record [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md))
Created: 2026-12-09
Status: draft

## Summary

Phase 0 ships instrumentation and nothing else: every HTML response begins carrying the `x-ok-cache`
header (lane, cache status, and — once keys exist — the surrogate keys the response holds), the lane
classification the header names, and a repeatable baseline capture for every public route. No
rendering behaviour changes, so the phase is safe to land on its own and every later phase's
graduation criterion can be measured against a before-image. The header is the observability
primitive the spec calls for in §9, and it is delivered before any cache exists, exactly so that a
later regression can be diagnosed rather than guessed at.

This document authorises **Phase 0 to full fidelity** and carries **Phases 1–3 as a sequenced
roadmap** (final section). Phases 1–3 are not decomposed into five-step task bodies here because they
cannot satisfy this repository's constraints for that format: the edge locale rewrite shares
`edge-filters.ts` and its pinning catalog test with Phase 0's filter registration; the
`app/(site)/[locale]` move is a single ~40-file atomic change that leaves the build broken between
any two split tasks; and the custom `cacheHandler` is one large component, not a bite-sized task.
They are decomposed individually once Phase 0's baseline exists.

## Files (whole-plan)

- Create:
  - `src/modules/platform/domain/cache-status.ts`
  - `src/modules/platform/domain/route-lane.ts`
  - `src/modules/gateway/filters/cache-status-filter.ts`
  - `src/modules/platform/application/cache-baseline.ts`
  - `scripts/capture-cache-baseline.mjs`
- Modify:
  - `src/modules/gateway/application/edge-filters.ts`
  - `tests/unit/gateway/access-log-filter.test.ts`
- Test:
  - `tests/unit/platform/cache-status.test.ts`
  - `tests/unit/platform/route-lane.test.ts`
  - `tests/unit/gateway/cache-status-filter.test.ts`
  - `tests/unit/platform/cache-baseline.test.ts`

## Execution notes

- The bootstrap gate of the `write-executable-plan` skill is CLOSED for this repository (no
  `## Session Config`, no `.orchestrator/bootstrap.lock`); the plan was authored directly against the
  repository's own conventions instead of scaffolding a parallel structure.
- Tasks 1–4 are file-disjoint and may be executed in parallel; no task's test command touches
  another task's files.
- Step 2 and Step 4 commands use `npm test -- <path>`, which is `vitest run <path>`. Coverage is not
  collected on these runs (`test:ci` owns coverage), so no threshold is at risk here.
- Confirm before starting Task 3 that `tests/unit/gateway/access-log-filter.test.ts` still holds the
  only catalog-order assertion for `EDGE_FILTERS` (line 50). It is the only test that pins the
  catalog.

---

## Task 1: The `x-ok-cache` value builder

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/platform/domain/cache-status.ts`
- Modify: none
- Test: `tests/unit/platform/cache-status.test.ts`

### Step 1: Write the failing test

File: `tests/unit/platform/cache-status.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  CACHE_STATUS_HEADER,
  formatCacheStatus,
  parseCacheStatus,
} from "@/src/modules/platform/domain/cache-status";

describe("formatCacheStatus", () => {
  it("names the lane and status alone when the response holds no keys", () => {
    expect(formatCacheStatus({ lane: "D", status: "BYPASS" })).toBe("D; BYPASS");
  });

  it("sorts and de-duplicates the surrogate keys", () => {
    expect(
      formatCacheStatus({
        lane: "A",
        status: "HIT",
        surrogateKeys: ["list:archive", "item:1", "item:1"],
      }),
    ).toBe("A; HIT; keys=item:1,list:archive");
  });

  it("appends the bypass reason after the keys", () => {
    expect(formatCacheStatus({ lane: "D", status: "BYPASS", bypassReason: "session" })).toBe(
      "D; BYPASS; reason=session",
    );
  });
});

describe("CACHE_STATUS_HEADER", () => {
  it("is the documented lowercase header name", () => {
    expect(CACHE_STATUS_HEADER).toBe("x-ok-cache");
  });
});

describe("parseCacheStatus", () => {
  it("round-trips a formatted value", () => {
    const value = formatCacheStatus({
      lane: "B",
      status: "STALE",
      surrogateKeys: ["chrome:en"],
      bypassReason: "no-store",
    });

    expect(parseCacheStatus(value)).toEqual({
      lane: "B",
      status: "STALE",
      surrogateKeys: ["chrome:en"],
      bypassReason: "no-store",
    });
  });

  it("returns null when the header is absent", () => {
    expect(parseCacheStatus(null)).toBeNull();
  });

  it("returns null when the lane is not a known lane", () => {
    expect(parseCacheStatus("Z; HIT")).toBeNull();
  });
});
```

Why: this pins the wire format of the `x-ok-cache` header (key ordering, reason placement) and its
inverse, so the filter, the baseline capture, and any future parser share one definition of the
header's grammar.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/platform/cache-status.test.ts`

Expected output:
```
FAIL  tests/unit/platform/cache-status.test.ts
Error: Failed to resolve import "@/src/modules/platform/domain/cache-status" from "tests/unit/platform/cache-status.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/platform/domain/cache-status.ts`

```ts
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
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/platform/cache-status.test.ts` (same as Step 2)

Expected output:
```
✓ tests/unit/platform/cache-status.test.ts (7 tests)
Test Files  1 passed (1)
Tests  7 passed (7)
```

### Step 5: Commit

Message:
```
feat(platform): add the x-ok-cache status formatter
```

Files staged: `src/modules/platform/domain/cache-status.ts`, `tests/unit/platform/cache-status.test.ts`

---

## Task 2: The route-to-lane classifier

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/platform/domain/route-lane.ts`
- Modify: none
- Test: `tests/unit/platform/route-lane.test.ts`

### Step 1: Write the failing test

File: `tests/unit/platform/route-lane.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import { classifyLane } from "@/src/modules/platform/domain/route-lane";

describe("classifyLane", () => {
  it.each([
    ["/", "B"],
    ["/content/abc", "B"],
    ["/topics", "B"],
    ["/u/scholar-1", "B"],
    ["/scholars", "A"],
    ["/tags/lothal", "A"],
    ["/categories/archaeology", "A"],
    ["/archive", "C"],
    ["/learning", "C"],
    ["/archive/xyz", "D"],
    ["/search", "D"],
    ["/community", "D"],
    ["/account/preferences", "D"],
    ["/api/metrics", "D"],
    ["/something-new", "D"],
  ])("classifies %s as lane %s", (pathname, lane) => {
    expect(classifyLane(pathname)).toBe(lane);
  });
});
```

Why: this pins the lane table the `x-ok-cache` header reports, including the fail-safe default — an
unlisted path is Lane D, so a route added without a lane assignment is never cached by accident.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/platform/route-lane.test.ts`

Expected output:
```
FAIL  tests/unit/platform/route-lane.test.ts
Error: Failed to resolve import "@/src/modules/platform/domain/route-lane" from "tests/unit/platform/route-lane.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/platform/domain/route-lane.ts`

```ts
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
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/platform/route-lane.test.ts` (same as Step 2)

Expected output:
```
✓ tests/unit/platform/route-lane.test.ts (15 tests)
Test Files  1 passed (1)
Tests  15 passed (15)
```

### Step 5: Commit

Message:
```
feat(platform): add the public route-to-lane classifier
```

Files staged: `src/modules/platform/domain/route-lane.ts`, `tests/unit/platform/route-lane.test.ts`

---

## Task 3: The `cacheStatus` edge filter

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/gateway/filters/cache-status-filter.ts`, `tests/unit/gateway/cache-status-filter.test.ts`
- Modify: `src/modules/gateway/application/edge-filters.ts`, `tests/unit/gateway/access-log-filter.test.ts`
- Test: `tests/unit/gateway/cache-status-filter.test.ts`

### Step 1: Write the failing test

File: `tests/unit/gateway/cache-status-filter.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { cacheStatusFilter } from "@/src/modules/gateway/filters/cache-status-filter";
import { CACHE_STATUS_HEADER } from "@/src/modules/platform/domain/cache-status";

function makeContext(overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "GET",
    pathname: "/",
    search: "",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-1",
    ...overrides,
  };
}

describe("cacheStatusFilter", () => {
  it("stamps MISS with the lane for a cacheable public route", async () => {
    const ctx = makeContext({ pathname: "/content/abc" });

    await cacheStatusFilter.run(ctx);

    expect(ctx.responseHeaders[CACHE_STATUS_HEADER]).toBe("B; MISS");
  });

  it("stamps BYPASS for a lane that is never cached", async () => {
    const ctx = makeContext({ pathname: "/account/preferences" });

    await cacheStatusFilter.run(ctx);

    expect(ctx.responseHeaders[CACHE_STATUS_HEADER]).toBe("D; BYPASS; reason=uncacheable-lane");
  });

  it("defers to a status an earlier filter already resolved", async () => {
    const ctx = makeContext({ meta: { cacheStatus: { lane: "B", status: "HIT" } } });

    await cacheStatusFilter.run(ctx);

    expect(ctx.responseHeaders[CACHE_STATUS_HEADER]).toBe("B; HIT");
  });

  it("does not match an api route", () => {
    expect(cacheStatusFilter.match(makeContext({ pathname: "/api/metrics" }))).toBe(false);
  });
});
```

Why: this verifies the header reaches the response for HTML routes, reports BYPASS for the never-cached
lane, and yields to a real status once a later phase sets one — the three behaviours the header is
relied on for.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/gateway/cache-status-filter.test.ts`

Expected output:
```
FAIL  tests/unit/gateway/cache-status-filter.test.ts
Error: Failed to resolve import "@/src/modules/gateway/filters/cache-status-filter" from "tests/unit/gateway/cache-status-filter.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/gateway/filters/cache-status-filter.ts`
- Modify: `src/modules/gateway/application/edge-filters.ts`
- Modify: `tests/unit/gateway/access-log-filter.test.ts`

`src/modules/gateway/filters/cache-status-filter.ts`:

```ts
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
```

`src/modules/gateway/application/edge-filters.ts`:

```ts
// src/modules/gateway/application/edge-filters.ts
import type { EdgeFilter } from "../domain/edge-filter";
import { accessLogFilter } from "../filters/access-log-filter";
import { authGateFilter } from "../filters/auth-gate-filter";
import { cacheStatusFilter } from "../filters/cache-status-filter";
import { csrfFilter } from "../filters/csrf-filter";
import { requestContextFilter } from "../filters/request-context-filter";
import { securityHeadersFilter } from "../filters/security-headers-filter";
import { trustedEdgeFilter } from "../filters/trusted-edge-filter";

/**
 * The edge filter catalog. `name`/`phase`/`order` are load-bearing (the parity suite and the
 * catalog-order assertion pin them); array position is documentation only — the pipeline sorts by
 * `order`.
 */
export const EDGE_FILTERS: readonly EdgeFilter[] = [
  requestContextFilter,
  trustedEdgeFilter,
  csrfFilter,
  authGateFilter,
  securityHeadersFilter,
  cacheStatusFilter,
  accessLogFilter,
];
```

`tests/unit/gateway/access-log-filter.test.ts` — replace the catalog-order assertion (the
`it("exports the filters in catalog order with fixed phases", ...)` body) with:

```ts
    expect(EDGE_FILTERS.map((f) => ({ name: f.name, phase: f.phase, order: f.order }))).toEqual([
      { name: "requestContext", phase: "pre", order: 0 },
      { name: "trustedEdge", phase: "pre", order: 10 },
      { name: "csrf", phase: "pre", order: 20 },
      { name: "authGate", phase: "pre", order: 30 },
      { name: "securityHeaders", phase: "post", order: 100 },
      { name: "cacheStatus", phase: "post", order: 150 },
      { name: "accessLog", phase: "post", order: 200 },
    ]);
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/gateway` (same as Step 2, widened to the catalog's directory)

Expected output:
```
✓ tests/unit/gateway/cache-status-filter.test.ts (4 tests)
✓ tests/unit/gateway/access-log-filter.test.ts (3 tests)
✓ tests/unit/gateway/edge-pipeline.test.ts
Test Files  3 passed (3)
```

### Step 5: Commit

Message:
```
feat(gateway): stamp the x-ok-cache header at the edge
```

Files staged: `src/modules/gateway/filters/cache-status-filter.ts`, `src/modules/gateway/application/edge-filters.ts`, `tests/unit/gateway/cache-status-filter.test.ts`, `tests/unit/gateway/access-log-filter.test.ts`

---

## Task 4: The baseline capture

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/platform/application/cache-baseline.ts`, `scripts/capture-cache-baseline.mjs`
- Modify: none
- Test: `tests/unit/platform/cache-baseline.test.ts`

### Step 1: Write the failing test

File: `tests/unit/platform/cache-baseline.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  buildBaselineReport,
  collectBaseline,
  type BaselineSample,
} from "@/src/modules/platform/application/cache-baseline";

describe("buildBaselineReport", () => {
  it("counts samples per lane and folds unlabelled ones into unknown", () => {
    const samples: BaselineSample[] = [
      { path: "/", status: 200, ttfbMs: 10, cache: { lane: "B", status: "MISS", surrogateKeys: [] } },
      { path: "/archive", status: 200, ttfbMs: 20, cache: { lane: "C", status: "MISS", surrogateKeys: [] } },
      { path: "/x", status: 404, ttfbMs: 5, cache: null },
    ];

    expect(buildBaselineReport(samples, "2026-12-09T00:00:00.000Z").byLane).toEqual({
      B: 1,
      C: 1,
      unknown: 1,
    });
  });
});

describe("collectBaseline", () => {
  it("records the status, ttfb and parsed cache header for each route", async () => {
    const response = {
      status: 200,
      headers: { get: (name: string) => (name === "x-ok-cache" ? "B; MISS" : null) },
    };
    const clock = [100, 130];

    const samples = await collectBaseline(
      "https://okkhor.io",
      ["/"],
      async () => response,
      () => clock.shift() ?? 0,
    );

    expect(samples).toEqual([
      { path: "/", status: 200, ttfbMs: 30, cache: { lane: "B", status: "MISS", surrogateKeys: [] } },
    ]);
  });
});
```

Why: this verifies the baseline record's shape and the TTFB measurement against an injected clock and
fetch, so the capture is deterministic and the report's lane tally is asserted without a live server.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/platform/cache-baseline.test.ts`

Expected output:
```
FAIL  tests/unit/platform/cache-baseline.test.ts
Error: Failed to resolve import "@/src/modules/platform/application/cache-baseline" from "tests/unit/platform/cache-baseline.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/platform/application/cache-baseline.ts`
- Create: `scripts/capture-cache-baseline.mjs`

`src/modules/platform/application/cache-baseline.ts`:

```ts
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
```

`scripts/capture-cache-baseline.mjs`:

```js
#!/usr/bin/env node
// Captures the Phase 0 cache baseline for the cacheable public surface
// (docs/architecture/cacheable-public-surface.md §11): one request per public route, recording the
// status, TTFB and the `x-ok-cache` header, so every later phase has a before-image to compare.
//
// Requires the app to be running. Usage:
//   node --import tsx scripts/capture-cache-baseline.mjs [baseUrl]

import { writeFileSync } from "node:fs";

import {
  BASELINE_ROUTES,
  buildBaselineReport,
  collectBaseline,
} from "../src/modules/platform/application/cache-baseline.ts";

const baseUrl = process.argv[2] ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const samples = await collectBaseline(baseUrl, BASELINE_ROUTES, (url) => fetch(url));
const capturedAt = new Date().toISOString();
const report = buildBaselineReport(samples, capturedAt);
const out = `docs/archive/cache-baseline-${capturedAt.slice(0, 10)}.json`;

writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(`cache baseline written to ${out} (${samples.length} routes against ${baseUrl})`);
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/platform/cache-baseline.test.ts` (same as Step 2)

Expected output:
```
✓ tests/unit/platform/cache-baseline.test.ts (2 tests)
Test Files  1 passed (1)
Tests  2 passed (2)
```

### Step 5: Commit

Message:
```
feat(platform): add the public-surface cache baseline capture
```

Files staged: `src/modules/platform/application/cache-baseline.ts`, `scripts/capture-cache-baseline.mjs`, `tests/unit/platform/cache-baseline.test.ts`

---

## Roadmap: Phases 1–3 (not decomposed to task bodies)

Each workstream below becomes its own five-step plan once Phase 0's baseline exists. The ordering
constraints are load-bearing: they are why these are not tasks in this document.

### Phase 1 — Locale in the URL (still fully dynamic)

- **W1.1 Locale path helpers — SHIPPED 2026-12-09.**
  `src/modules/experience/i18n/locale-path.ts`: `parseLocaleFromPath(pathname)` and
  `localizePath(locale, path)`, re-exported from the i18n barrel. Both are strict about case (a
  non-canonical `/BN/archive` is a misspelling for the edge to canonicalize, not a second
  representation of the resource), every locale is prefixed including `en` (§4.1), and
  `localizePath` replaces rather than stacks an existing prefix so the language switch is idempotent.
- **W1.2 Edge locale rewrite.** A `localeRewrite` filter that rewrites an unprefixed public path to the
  default locale, using `parseLocaleFromPath` / `localizePath` from W1.1. It touches
  `edge-filters.ts` and the catalog assertion in `tests/unit/gateway/access-log-filter.test.ts`; Task 3
  above has landed, so both files are free.
- **W1.3 Route move.** Public pages move under `app/(site)/[locale]/…`. This is one atomic ~40-file
  change: the build is broken between any two split halves, so it cannot be decomposed file-disjointly.
- **W1.4 Metadata.** `hreflang`, canonical, and the sitemap; `getLocaleFromParams` in `app/i18n.ts`.
- **Graduation:** unprefixed URLs resolve; no redirect loops; `<html lang>` correct.

### Phase 2 — Route groups, the lane manifest, the advisory gate

- **W2.1 Two root layouts.** `app/(site)/[locale]/layout.tsx` (locale from the path parameter) and
  `app/(staff)/layout.tsx` (cookie locale); delete `app/layout.tsx`. Must land with W1.3's route move.
- **W2.2 Lane manifest.** Promote `src/modules/platform/domain/route-lane.ts` from a seed to the
  authoritative manifest the design and the gate both read.
- **W2.3 Rendering gate.** `scripts/check-rendering.mjs`, advisory first, wired into `npm run ci`
  alongside `docs:check` and `env:check`. Fails when a Lane A/B route references
  `cookies() | headers() | searchParams | noStore | connection()`.
- **Graduation:** the build's route table matches the manifest.

### Phase 3 — ISR, the shared cache handler, the shell split

- **W3.1 Custom `cacheHandler`.** One class implementing Next's `IncrementalCache` contract over R2
  (bytes) and Redis (tags, metadata, reverse index), wired through the **top-level `cacheHandler`
  option** in `next.config.ts` (confirmed present in 15.5.29, alongside `cacheMaxMemorySize`). This is
  a single large component — its own plan, not a task.
- **W3.2 Remove cookie dependencies lane by lane.** `getLocale` gains its path-parameter form for
  `(site)`; `getSettingsViewer` and its siblings are reached only inside Lane D. Removes the site-wide
  `revalidatePath("/", "layout")` from `app/locale-actions.ts`.
- **W3.3 Shell split and islands.** `app/(okhor)/consumer-shell-server.tsx` loses the per-viewer bytes:
  avatar, initials, unread count, and plan label move to a client island calling an authorized,
  uncached viewer endpoint; theme moves to a blocking inline script. The shell body stays cached.
- **W3.4 Gate enforcing plus the safety tests.** Flip the rendering gate to enforcing; add the
  cache-safety test (anonymous vs authenticated Lane B shell must be byte-identical, islands excluded),
  the leak assertion, and the purge contract test (Phase 5's map, pinned early).
- **Graduation:** Lane A and B hit ratio at least 95% on a single instance; safety test green.

### Deferred

Phases 4–6 (Worker edge delivery and R2 artifacts, the outbox and reconciliation sweep, the media
contract) remain deferrable indefinitely without invalidating Phases 0–3 — the spec's §12 makes that
deferability the test of the architecture's factoring. They are not in scope for this plan.
