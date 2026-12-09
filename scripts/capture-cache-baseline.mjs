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
