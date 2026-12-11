#!/usr/bin/env node
// The Phase-4 graduation load test (`docs/architecture/cacheable-public-surface.md` §9, §11 row 4).
//
// Phase 0 captured a before-image (`scripts/capture-cache-baseline.mjs` → the baseline JSON in
// `docs/archive`). This script produces the after-image the phase graduates on: it drives the public
// surface for a fixed duration and reports the §9 SLIs — edge hit ratio by lane and prefix, TTFB p50
// /p95, and the origin request rate — then prints the §9 SLO checks and compares against the Phase 0
// baseline.
//
// Usage:
//   node scripts/load-test-edge.mjs --target https://qa.okkhor.io --duration 60
//
// The row's *second* exit criterion (the fail-open drill) is a deliberate operator step, not part of
// this script: remove the edge Worker's route, then `curl -I https://qa.okkhor.io/en/scholars` and
// confirm origin still answers 200 — the site stays serving with the Worker gone.

import { readFileSync, writeFileSync } from "node:fs";

import { CACHE_STATUS_HEADER, parseCacheStatus } from "../src/modules/platform/domain/cache-status.ts";

const BASELINE_PATH = "docs/archive/cache-baseline-2026-12-09.json";

/** The public routes the Phase 0 baseline covered; after Phase 1 the same routes carry a locale prefix. */
const BASELINE_ROUTES = [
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

const LANES = ["A", "B", "C", "D", "media"];

function parseArgs(argv) {
  const args = { target: process.env.NEXT_PUBLIC_SITE_URL ?? "", duration: 30, concurrency: 8, locale: "en", out: "" };

  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === "--target") args.target = value;
    else if (key === "--duration") args.duration = Number(value);
    else if (key === "--concurrency") args.concurrency = Number(value);
    else if (key === "--locale") args.locale = value;
    else if (key === "--out") args.out = value;
    else if (key === "--paths") args.paths = value.split(",").map((p) => p.trim()).filter(Boolean);
  }

  return args;
}

/** The value at the `p`-th percentile of an ascending array, or `null` for an empty input. */
function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

function median(sorted) {
  return percentile(sorted, 50);
}

const args = parseArgs(process.argv.slice(2));
if (!args.target) {
  console.error(
    "usage: node scripts/load-test-edge.mjs --target <baseUrl> [--duration 30] [--concurrency 8] [--locale en] [--paths /a,/b]",
  );
  process.exit(1);
}

const routes =
  args.paths ?? BASELINE_ROUTES.map((route) => (route === "/" ? `/${args.locale}` : `/${args.locale}${route}`));

const samples = [];
const failures = [];
const deadline = Date.now() + Math.max(1, args.duration) * 1000;
let cursor = 0;

async function worker() {
  while (Date.now() < deadline) {
    const path = routes[cursor++ % routes.length];
    const startedAt = performance.now();

    try {
      // `manual`: the sample must describe the requested route's own response, matching the Phase 0
      // capture so the two reports compare. A locale or auth redirect shows up as a 3xx, not a lane.
      const response = await fetch(new URL(path, args.target).toString(), {
        redirect: "manual",
        headers: { "user-agent": "okkhor-load-test" },
      });
      // Drain the body so the connection is released; an abandoned stream skews the next timing.
      await response.arrayBuffer().catch(() => {});

      samples.push({
        path,
        status: response.status,
        ttfbMs: performance.now() - startedAt,
        cache: parseCacheStatus(response.headers.get(CACHE_STATUS_HEADER)),
      });
    } catch (error) {
      failures.push({ path, error: String(error) });
    }
  }
}

await Promise.all(Array.from({ length: Math.max(1, args.concurrency) }, worker));

// --- summarise ---------------------------------------------------------------
const served = samples.filter((sample) => sample.status >= 200 && sample.status < 300);
const redirects = samples.length - served.length;
const laneSamples = served.filter((sample) => sample.cache !== null);

const byLane = {};
for (const lane of LANES) byLane[lane] = { total: 0, hit: 0 };
for (const sample of laneSamples) {
  const lane = sample.cache.lane;
  byLane[lane] ??= { total: 0, hit: 0 };
  byLane[lane].total += 1;
  if (sample.cache.status === "HIT") byLane[lane].hit += 1;
}

const byPrefix = {};
for (const sample of laneSamples) {
  const prefix = `/${sample.path.split("/").filter(Boolean)[1] ?? ""}`;
  byPrefix[prefix] ??= { total: 0, hit: 0 };
  byPrefix[prefix].total += 1;
  if (sample.cache.status === "HIT") byPrefix[prefix].hit += 1;
}

const sortedTtfb = served.map((sample) => sample.ttfbMs).sort((a, b) => a - b);
const ttfb = { p50: median(sortedTtfb), p95: percentile(sortedTtfb, 95) };

const originRequests = laneSamples.filter((sample) => sample.cache.status !== "HIT").length;
const originRequestRate = laneSamples.length > 0 ? originRequests / laneSamples.length : null;

const ab = {
  total: byLane.A.total + byLane.B.total,
  hit: byLane.A.hit + byLane.B.hit,
};
const laneABHitRatio = ab.total > 0 ? ab.hit / ab.total : null;

const formatRatio = (value) => (value === null ? "n/a" : `${(value * 100).toFixed(1)}%`);
const formatMs = (value) => (value === null ? "n/a" : `${value.toFixed(0)}ms`);

console.log(`\nedge load test → ${args.target} (${routes.length} routes, ${args.duration}s, concurrency ${args.concurrency})`);
console.log(`requests: ${samples.length} served, ${redirects} redirect/non-2xx, ${failures.length} failed\n`);

console.log("lane            reqs    hit ratio");
for (const lane of Object.keys(byLane).sort()) {
  const bucket = byLane[lane];
  if (bucket.total === 0) continue;
  console.log(`  ${lane.padEnd(12)} ${String(bucket.total).padStart(5)}    ${formatRatio(bucket.hit / bucket.total)}`);
}

console.log("\nprefix          reqs    hit ratio");
for (const prefix of Object.keys(byPrefix).sort()) {
  const bucket = byPrefix[prefix];
  console.log(`  ${prefix.padEnd(12)} ${String(bucket.total).padStart(5)}    ${formatRatio(bucket.hit / bucket.total)}`);
}

// --- the §9 SLO checks and the Phase 0 comparison ----------------------------
let baseline = null;
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
} catch {
  // No baseline in this checkout; report the SLO checks alone.
}

console.log(
  `\nTTFB  p50 ${formatMs(ttfb.p50)}   p95 ${formatMs(ttfb.p95)}   origin request rate ${formatRatio(originRequestRate)}`,
);
if (baseline) {
  const baselineTtfb = baseline.samples.map((sample) => sample.ttfbMs).sort((a, b) => a - b);
  const baselineHit = (baseline.byLane.A ?? 0) + (baseline.byLane.B ?? 0);
  console.log(
    `baseline (${baseline.capturedAt.slice(0, 10)})  p50 ${formatMs(median(baselineTtfb))}   p95 ${formatMs(percentile(baselineTtfb, 95))}   ` +
      `A+B samples ${baselineHit} (all MISS — 0% edge hits)`,
  );
}

const sloPass = laneABHitRatio !== null && laneABHitRatio >= 0.95;
console.log(`\nSLO  Lane A and B hit ratio ≥ 95% → ${formatRatio(laneABHitRatio)}  ${sloPass ? "PASS" : "FAIL"}`);

const capturedAt = new Date().toISOString();
const out = args.out || `docs/archive/edge-load-test-${capturedAt.slice(0, 10)}.json`;
writeFileSync(
  out,
  `${JSON.stringify(
    {
      capturedAt,
      target: args.target,
      durationSeconds: args.duration,
      concurrency: args.concurrency,
      routes,
      requests: { served: served.length, redirects, failed: failures.length },
      byLane,
      byPrefix,
      ttfb,
      originRequestRate,
      slo: { laneABHitRatio, target: 0.95, pass: sloPass },
      baseline: baseline ? { capturedAt: baseline.capturedAt, byLane: baseline.byLane } : null,
    },
    null,
    2,
  )}\n`,
);
console.log(`load-test report written to ${out}`);
