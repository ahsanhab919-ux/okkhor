# Plan: Cacheable public surface — Phase 2, the authoritative lane manifest and the advisory rendering gate

Source: [cacheable-public-surface.md](../architecture/cacheable-public-surface.md) (Phase 2 of the Phase 0–6 rollout in §11; §6 the lanes, §10 the guardrails; decision record [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md); preceded by [Phase 1](2026-12-09-locale-in-url-phase-1.md))
Created: 2026-12-09
Status: draft

## Summary

Phase 1 put the locale in the URL and split the shell into `app/(site)/[locale]` and `app/(staff)`.
Phase 2 makes the **lane taxonomy a machine-checked declaration**: one file that both the lane
classifier and the edge's locale filter read (§10, "the design and the gate read the same file"),
and one **advisory** script that reports where the declared lanes are already violated.

Two intentions, nothing more:

1. **The authoritative lane manifest.** §6's lane table becomes a single data file. It replaces the
   **two** hard-coded lists that today carry the same information twice — `classifyLane`'s lane
   prefixes in [route-lane.ts](../../src/modules/platform/domain/route-lane.ts) and
   `NON_LOCALIZED_PREFIXES` in
   [locale-rewrite-filter.ts](../../src/modules/gateway/filters/locale-rewrite-filter.ts). Both
   files' docblocks already promise this collapse ("Phase 2's lane manifest becomes the authoritative
   version of this table"; "it collapses into the lane manifest in Phase 2"). No behaviour changes:
   the existing 26 + 15 unit rows must stay green untouched.
2. **`scripts/check-rendering.mjs`, advisory.** §10's rendering gate: a route declared Lane A or B
   that reaches `cookies()`, `headers()`, `searchParams`, `noStore()`, or `connection()` cannot be
   served from the edge as one artifact for every visitor. It follows the repository's existing
   `check-docs.mjs` / `check-env-parity.mjs` precedents. Per §10 it **"ships advisory first, then
   enforcing, so it cannot block the work that makes it passable"** — Phase 2 ships it advisory.

Phase 2's graduation criterion is the one §11 writes for it: **"The build route table matches the
manifest."** That is reachable now (it is a static comparison). The *rendering* half of the gate will
keep reporting hits until Phase 3 removes the cookie reads and splits the shell; that is expected and
is exactly why the gate ships advisory.

### Scope reconciliation (read this before the tasks)

Three things about this phase's boundary are worth stating plainly, because the source documents do
not agree on them:

- **The route-group restructure and the two root layouts are already done.** Spec §11's Phase 2 row
  lists four items — *"Route-group restructure, two root layouts, lane manifest, rendering gate
  advisory."* The first two landed in **Phase 1**, commit `8303aeb`
  (`feat(app): put the locale in the URL and split the shell`). This plan is the remaining two items
  only. Nothing here moves a route or a layout.
- **The shell split moved to Phase 3.** The Phase 1 plan's roadmap bullet bundled the shell split
  into Phase 2; spec §11 puts *"shell split and islands"* in **Phase 3**, beside the per-lane cookie
  removal and the custom `cacheHandler`, where the work that makes A/B clean actually happens. This
  plan follows the spec: **no shell split, no islands, no `consumer-shell-server.tsx` change.** The
  gate is what will *prove* Phase 3 is done.
- **ADR-012 names the same work more finely.** ADR-012's `## Rollout Plan` numbers Phase 0, 1, then
  **2a** (Lane A static), **2b** (Lane C facet), **2c** (Lane B shell split), **3** (edge cache
  rules), **4** (docs/finishing). Spec §11 collapses 2a+2b+2c into its Phase 3 and relabels everything
  after. So: **ADR 2a/2b/2c = spec Phase 3**, and **ADR 3 = spec Phase 4**. Spec §11's Phase 2 — this
  plan — has no ADR-012 number of its own; it is the manifest + gate that ADR-012 presumes.

## Files (whole-plan)

- Create:
  - `src/modules/platform/domain/lane-manifest.json`
  - `src/modules/platform/domain/lane-manifest.ts`
  - `scripts/check-rendering.mjs`
  - `tests/unit/platform/lane-manifest.test.ts`
- Modify:
  - `src/modules/platform/domain/route-lane.ts` (read the manifest; drop the local prefixes)
  - `src/modules/gateway/filters/locale-rewrite-filter.ts` (read the manifest; drop the local denylist)
  - `package.json` (add `render:check`; insert it into `ci` after `build`)
- Delete:
  - *(none)*
- Test:
  - `tests/unit/platform/route-lane.test.ts` — **unchanged**; the proof that Task 1 is
    behaviour-preserving (26 rows: 15 unprefixed + 11 locale-prefixed).
  - `tests/unit/gateway/locale-rewrite-filter.test.ts` — **unchanged**; the proof that the denylist
    move kept the filter's 15 pipeline rows green.

## Execution notes

- **One release, two commits.** Unlike Phase 1, nothing here is order-dependent and no intermediate
  commit is undeployable. Task 1 is a behaviour-neutral refactor behind two unchanged test files;
  Task 2 *adds* a script and one advisory `ci` step. Either commit could ship alone; they are split by
  subject so the refactor's zero-diff can be reviewed on its own.
- **The gate needs a build first.** `scripts/check-rendering.mjs` reads
  `.next/app-path-routes-manifest.json`, so it must run **after** `next build`. Run standalone it warns
  and skips (advisory). `ci` already builds before it would run, so wiring it after `build` is correct.
- **`ci` must not change colour.** The script exits `0` while `ENFORCING` is `false`, so appending it
  to `ci` adds a report without adding a failure mode. Graduating it (Phase 3) is flipping one
  constant.
- **PowerShell 5.** No heredocs, no `&&`; chain with `;`. Quote any path containing `()` or `[]`.
- **`docs:check` hard-gate.** A new doc under `docs/plans/` is link-checked (a broken relative link
  exits non-zero) but is **not** index-gated — `INDEXED_FOLDERS` covers `docs/architecture` and
  `docs/adr` only — so landing this plan needs no `README` edit. The links in its header use balanced
  parentheses, which `LINK_RE` tolerates.
- **Coverage.** New source under `src/**` counts toward the thresholds
  (`statements 66 / branches 53 / functions 61 / lines 66`); the new manifest test and the two
  unchanged suites keep the manifest module fully exercised.
- **No API surface.** This phase touches no route handler, so the `postman/skills/api-engineer`
  obligation is not engaged.

---

## Task 1: the authoritative lane manifest

**Owner: code-implementer**
**Estimated: 35–45 min**

§6's lane table currently lives in **two** places that must agree by hand:

- [route-lane.ts](../../src/modules/platform/domain/route-lane.ts) — the **lane** table
  (`/`→B, `/topics`+`/content/*`+`/u/*`→B, `/scholars`+`/tags/*`+`/categories/*`→A,
  `/archive`+`/learning`→C, everything else→D).
- [locale-rewrite-filter.ts](../../src/modules/gateway/filters/locale-rewrite-filter.ts) — the
  **non-localized** denylist (`/api`, `/_next`, `/auth`, `/admin`, `/admin-console`, `/scholar-os`,
  `/studio`), i.e. the `(staff)`/asset membership that decides whether the edge rewrites at all.

They are different in kind — one is a *lane* assignment, the other a *localization* membership — but
they are both "the table §6/§7.1 describe," and both files say they will collapse here. This task puts
them in one manifest file that the app imports and the gate (Task 2) reads as data.

The manifest is **JSON** so that `scripts/check-rendering.mjs` (plain Node, no build step — the
`check-env-parity.mjs` precedent) reads the *same file* the TypeScript modules do, with no second
copy and no `tsx`-in-CI indirection. `tsconfig.json` already sets `resolveJsonModule: true`, so the
typed wrapper imports it directly.

### Files

- Create `src/modules/platform/domain/lane-manifest.json`
- Create `src/modules/platform/domain/lane-manifest.ts`
- Create `tests/unit/platform/lane-manifest.test.ts`
- Modify `src/modules/platform/domain/route-lane.ts`
- Modify `src/modules/gateway/filters/locale-rewrite-filter.ts`

### Step 1: author the manifest data

**File:** `src/modules/platform/domain/lane-manifest.json`

The patterns mirror the current `classifyLane` branches exactly — same order (first match wins), same
`exact` vs `subtree` semantics — so the 26 existing rows cannot move. `"exact"` is what keeps
`/archive/xyz` off Lane C and `/scholars/x` off Lane A; `"subtree"` is `isAtOrUnder`.

```json
{
  "defaultLane": "D",
  "lanes": [
    { "pattern": "/", "match": "exact", "lane": "B" },
    { "pattern": "/topics", "match": "exact", "lane": "B" },
    { "pattern": "/content", "match": "subtree", "lane": "B" },
    { "pattern": "/u", "match": "subtree", "lane": "B" },
    { "pattern": "/scholars", "match": "exact", "lane": "A" },
    { "pattern": "/tags", "match": "subtree", "lane": "A" },
    { "pattern": "/categories", "match": "subtree", "lane": "A" },
    { "pattern": "/archive", "match": "exact", "lane": "C" },
    { "pattern": "/learning", "match": "exact", "lane": "C" }
  ],
  "nonLocalizedPrefixes": [
    "/_next",
    "/admin",
    "/admin-console",
    "/api",
    "/auth",
    "/scholar-os",
    "/studio"
  ]
}
```

### Step 2: author the typed wrapper

**File:** `src/modules/platform/domain/lane-manifest.ts`

The module owns the two resolvers both consumers need, so neither has a private copy: `laneForPath`
(what `classifyLane` calls) and `isNonLocalizedPath` (what the edge filter calls).

```ts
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
```

### Step 3: rewire `classifyLane`

**File:** `src/modules/platform/domain/route-lane.ts` *(replace the whole file)*

`classifyLane` keeps its name and signature — it is the domain entry point the rest of the app and
`route-lane.test.ts` call — but its body becomes `laneForPath(stripLocale(pathname))`. `stripLocale`
stays here (it is about the *pathname*, not the lane table); the local `isAtOrUnder` moves into the
manifest module, where the second consumer can share it.

```ts
import type { CacheLane } from "./cache-status";
import { laneForPath } from "./lane-manifest";
import { parseLocaleFromPath } from "./locale-path";

/**
 * Classifies a public pathname into its delivery lane (`cacheable-public-surface.md` §6, the table
 * ADR-012 classifies routes by). The table itself is the lane manifest (`lane-manifest.ts`) — the one
 * file the design and the rendering gate both read (§10).
 *
 * An unlisted path resolves to Lane D — never cached — so a route added without a lane assignment
 * fails safe rather than being cached incorrectly.
 *
 * The path is locale-stripped first, so `/en/archive` and `/archive` classify identically: the edge
 * rewrites unprefixed public paths to the default locale before this runs, and the manifest's
 * patterns are unprefixed.
 */

/** Drops a leading locale segment, so `/en/archive` classifies like `/archive`. */
function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

export function classifyLane(pathname: string): CacheLane {
  return laneForPath(stripLocale(pathname));
}
```

### Step 4: rewire the locale filter's denylist

**File:** `src/modules/gateway/filters/locale-rewrite-filter.ts` *(replace the whole file)*

Delete the local `NON_LOCALIZED_PREFIXES` array and `isNonLocalizedPath`; import
`isNonLocalizedPath` from the manifest instead. `gateway` already depends on `platform/domain`
(`module-boundaries.md` §5.2/§5.4), so this adds no edge. Everything else — the `match`/`run` pair,
order 40, the rewrite-not-redirect choice — is unchanged.

```ts
import { DEFAULT_LOCALE } from "@/src/modules/platform/domain/locale";
import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
import { isNonLocalizedPath } from "@/src/modules/platform/domain/lane-manifest";

import type { EdgeContext } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * Normalizes an unprefixed public path to the default locale (`cacheable-public-surface.md` §4.1,
 * §7.1). It **rewrites** rather than redirects, so the browser URL is unchanged and `/archive` and
 * `/en/archive` normalize to one path before the lane classifier, the cache key or the `x-ok-cache`
 * header ever see them — one resource, one cache entry, one render.
 *
 * The non-localized set (the API surface, `/_next`, every `(staff)` subtree) comes from the lane
 * manifest (`platform/domain/lane-manifest.ts`), the same file the lane classifier reads — §10's
 * "the design and the gate read the same file". It is a denylist rather than an allowlist because an
 * unknown public path must still be localized (fail toward the prefixed surface).
 *
 * It runs at order 40: after `authGate` (30), so it never changes the path the gate decides on, and
 * before the post filters, so everything downstream keys on the normalized path.
 */
export const localeRewriteFilter: EdgeFilter = {
  name: "localeRewrite",
  phase: "pre",
  order: 40,
  match: (ctx: EdgeContext) => {
    if (parseLocaleFromPath(ctx.pathname) !== null) return false;
    return !isNonLocalizedPath(ctx.pathname);
  },
  run(ctx: EdgeContext) {
    ctx.pathname = localizePath(DEFAULT_LOCALE, ctx.pathname);
  },
};
```

### Step 5: cover the manifest module directly

**File:** `tests/unit/platform/lane-manifest.test.ts`

`route-lane.test.ts` proves `classifyLane` did not move; this file proves the manifest itself is
well-formed and that `isNonLocalizedPath` — which previously had no direct test — behaves. It is also
what keeps the new `lane-manifest.ts` above the coverage line.

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import { CACHE_LANES } from "@/src/modules/platform/domain/cache-status";
import {
  DEFAULT_LANE,
  LANE_MANIFEST,
  NON_LOCALIZED_PREFIXES,
  isNonLocalizedPath,
  laneForPath,
} from "@/src/modules/platform/domain/lane-manifest";

describe("lane manifest", () => {
  it("only declares lanes the cache vocabulary knows", () => {
    for (const entry of LANE_MANIFEST) {
      expect(CACHE_LANES).toContain(entry.lane);
    }
    expect(CACHE_LANES).toContain(DEFAULT_LANE);
  });

  it("declares each pattern once and keeps patterns locale-free", () => {
    const patterns = LANE_MANIFEST.map((entry) => entry.pattern);
    expect(new Set(patterns).size).toBe(patterns.length);
    for (const pattern of patterns) {
      expect(pattern.startsWith("/en")).toBe(false);
      expect(pattern.startsWith("/bn")).toBe(false);
    }
  });

  it("resolves exact patterns alone and subtree patterns inclusively", () => {
    expect(laneForPath("/archive")).toBe("C");
    expect(laneForPath("/archive/xyz")).toBe("D");
    expect(laneForPath("/scholars")).toBe("A");
    expect(laneForPath("/scholars/extra")).toBe("D");
    expect(laneForPath("/content")).toBe("B");
    expect(laneForPath("/content/abc")).toBe("B");
  });

  it("fails safe to the default lane for an unlisted path", () => {
    expect(laneForPath("/something-new")).toBe(DEFAULT_LANE);
    expect(DEFAULT_LANE).toBe("D");
  });

  it("knows the non-localized prefixes and nothing else", () => {
    expect(NON_LOCALIZED_PREFIXES).toContain("/api");
    for (const pathname of ["/api/health", "/admin", "/admin-console/x", "/auth/signin", "/scholar-os/a", "/studio/new", "/_next/static/x"]) {
      expect(isNonLocalizedPath(pathname)).toBe(true);
    }
    for (const pathname of ["/archive", "/en/archive", "/topic"]) {
      expect(isNonLocalizedPath(pathname)).toBe(false);
    }
  });
});
```

### Step 6: verify Task 1 is behaviour-neutral

**Command:**

```powershell
npm run test -- tests/unit/platform/route-lane.test.ts tests/unit/gateway/locale-rewrite-filter.test.ts tests/unit/platform/lane-manifest.test.ts
```

**Expected output:** three suites pass, including the **26** `classifyLane` rows and the **15**
`localeRewriteFilter` rows with their source files unchanged — the evidence that the manifest
reproduces both retired lists exactly.

Then the type/lint gate:

```powershell
npm run typecheck ; npm run lint
```

**Expected output:** exit 0 for both.

### Step 7: Commit

```
refactor(platform): make the lane manifest the single source for lanes and localization

Replace the two hard-coded prefix lists (classifyLane's lane branches and
localeRewriteFilter's non-localized denylist) with src/modules/platform/domain/lane-manifest.{json,ts},
which both files now read — §10's "the design and the gate read the same file". Behaviour is
unchanged: route-lane.test.ts and locale-rewrite-filter.test.ts pass untouched. The JSON form lets the
Phase 2 rendering gate read the same data with no build step.
```

**Files staged:**
`src/modules/platform/domain/lane-manifest.json`,
`src/modules/platform/domain/lane-manifest.ts`,
`src/modules/platform/domain/route-lane.ts`,
`src/modules/gateway/filters/locale-rewrite-filter.ts`,
`tests/unit/platform/lane-manifest.test.ts`

---

## Task 2: `scripts/check-rendering.mjs` (advisory)

**Owner: code-implementer**
**Estimated: 45–60 min**

§10's rendering gate. A route declared Lane A or Lane B must render with no per-request input; a route
in those lanes that reaches `cookies()`, `headers()`, `searchParams`, `noStore()`, or `connection()`
cannot be one shared edge artifact. The gate reads the built route table and the lane manifest and
reports the violation.

**Why it scans the import graph, not just the page file.** The real violations are one import away:
`/topics`'s `page.tsx` calls `getCommunityViewer()`, which lives in `app/community-session.ts` and is
where `cookies()` is actually reached; `/`'s chrome read is in the shared
`app/consumer-shell-server.tsx`. A per-file grep of `page.tsx` would miss every one of them, so the
script resolves each route module's local import graph (bounded BFS over `@/…` and relative
specifiers under `app/` and `src/`, package specifiers ignored) and scans the files it reaches.

**Why it will not be green in Phase 2.** Until Phase 3 splits the shell, every Lane A/B route renders
the shared consumer chrome, which reads the viewer — so the report will list them all. §10 anticipates
precisely this: the gate *"ships advisory first, then enforcing, so it cannot block the work that
makes it passable."* The `ENFORCING` constant is the graduation switch.

### Files

- Create `scripts/check-rendering.mjs`
- Modify `package.json`

### Step 1: author the gate

**File:** `scripts/check-rendering.mjs`

Modelled on `scripts/check-env-parity.mjs`: a top-of-file block comment describing what it verifies
and how it is used, `new URL(..., import.meta.url)` for repo-relative reads, `console.warn`/`console.error`
with `!`/`✗` prefixes, and a single `process.exit` at the end.

```js
#!/usr/bin/env node
// Advisory rendering gate (`cacheable-public-surface.md` §10).
//
// Every route the lane manifest declares Lane A or Lane B must render with no per-request input: a
// route in one of those lanes that reaches cookies(), headers(), searchParams, noStore() or
// connection() cannot be served from the edge as one artifact for every visitor. This script resolves
// each public route in the built route table to its lane (reading the same lane-manifest.json the app
// reads) and scans the route's local import graph for those primitives.
//
// It ships ADVISORY (§10: "advisory first, then enforcing, so it cannot block the work that makes it
// passable"): it prints every hit and exits 0. Flip ENFORCING to true to graduate it — Phase 3, once
// the shell split has removed the shared chrome's viewer read.
//
// Usage: npm run render:check        (after `next build`; reads .next/app-path-routes-manifest.json)
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ENFORCING = false;
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MANIFEST = JSON.parse(
  readFileSync(join(ROOT, "src/modules/platform/domain/lane-manifest.json"), "utf8"),
);
const ROUTE_TABLE = join(ROOT, ".next/app-path-routes-manifest.json");

// Element 0 is the label printed; element 1 matches a call, not a member access (`obj.headers(`).
const PRIMITIVES = [
  ["cookies()", /(?<![.\w])cookies\s*\(/],
  ["headers()", /(?<![.\w])headers\s*\(/],
  ["searchParams", /(?<![.\w])searchParams\b/],
  ["noStore()", /(?<![.\w])noStore\s*\(/],
  ["connection()", /(?<![.\w])connection\s*\(/],
];

const FROM_RE = /\bfrom\s+["']([^"']+)["']/g;
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function isAtOrUnder(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function laneForPath(pathname) {
  for (const entry of MANIFEST.lanes) {
    const hit =
      entry.match === "exact" ? pathname === entry.pattern : isAtOrUnder(pathname, entry.pattern);
    if (hit) return entry.lane;
  }
  return MANIFEST.defaultLane;
}

function resolveSpecifier(specifier, fromFile) {
  let base;
  if (specifier.startsWith("@/")) base = join(ROOT, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return null; // a package, not the project's own graph

  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (existsSync(candidate) && /\.(ts|tsx)$/.test(candidate)) return candidate;
  }
  return null;
}

function scanGraph(entryFile) {
  const hits = [];
  const seen = new Set([entryFile]);
  const queue = [entryFile];

  while (queue.length > 0) {
    const file = queue.shift();
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }

    text.split("\n").forEach((line, index) => {
      for (const [label, pattern] of PRIMITIVES) {
        if (pattern.test(line)) hits.push({ primitive: label, file, line: index + 1 });
      }
    });

    FROM_RE.lastIndex = 0;
    let match;
    while ((match = FROM_RE.exec(text)) !== null) {
      const next = resolveSpecifier(match[1], file);
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }

  return hits;
}

function relative(file) {
  return file.slice(ROOT.length).split(sep).join("/");
}

function main() {
  if (!existsSync(ROUTE_TABLE)) {
    console.warn(
      "! render:check: no .next/app-path-routes-manifest.json — run `next build` first (advisory, skipped)",
    );
    return 0;
  }

  const routes = JSON.parse(readFileSync(ROUTE_TABLE, "utf8")); // { "/(site)/[locale]/…/page": "/[locale]/…" }
  let hits = 0;
  let scanned = 0;

  for (const key of Object.keys(routes)) {
    const match = key.match(/^\/\(site\)\/\[locale\](\/.*)?\/page$/);
    if (!match) continue;

    const routePath = match[1] ?? "/";
    const lane = laneForPath(routePath);
    if (lane !== "A" && lane !== "B") continue;

    scanned += 1;
    const entryFile = join(ROOT, "app", `${key.slice(1)}.tsx`);
    if (!existsSync(entryFile)) {
      console.warn(`! ${routePath} (lane ${lane}): source not found at ${relative(entryFile)}`);
      continue;
    }

    for (const hit of scanGraph(entryFile)) {
      hits += 1;
      console.log(
        `! ${routePath} (lane ${lane}): ${hit.primitive} at ${relative(hit.file)}:${hit.line}`,
      );
    }
  }

  if (hits === 0) {
    console.log(`✓ render:check: ${scanned} Lane A/B route(s) take no per-request input`);
  } else {
    console.log(
      `! render:check: ${hits} advisory hit(s) across ${scanned} Lane A/B route(s) — expected until the Phase 3 shell split`,
    );
  }

  return ENFORCING && hits > 0 ? 1 : 0;
}

process.exit(main());
```

### Step 2: register the script and give it a place in `ci`

**File:** `package.json`

Add a `render:check` script next to the other gate scripts, and insert it into `ci` **after `build`**
(so `.next` exists) and before `docs:check`. Because it exits `0` while advisory, `ci`'s exit code is
unchanged — it adds a report, not a failure mode.

```json
"render:check": "node scripts/check-rendering.mjs",
```

```json
"ci": "npm run lint && npm run typecheck && npm run test:ci && npm run build && npm run render:check && npm run docs:check",
```

### Step 3: run the gate against a real build

**Command:**

```powershell
npm run build ; npm run render:check
```

**Expected output:** the build succeeds, then the gate prints one `!` line per primitive it finds on a
Lane A/B route (the shared chrome makes this list long today) and closes with the advisory summary
line. **Exit code 0.**

### Step 4: Commit

```
feat(scripts): add the advisory rendering gate

Add scripts/check-rendering.mjs (`cacheable-public-surface.md` §10): it reads the lane manifest and the
built route table, resolves every public Lane A/B route to its lane, walks each route's local import
graph, and reports any reach for cookies(), headers(), searchParams, noStore() or connection(). It
ships advisory (ENFORCING = false, exit 0) per §10 — it cannot pass until the Phase 3 shell split, and
must not block the work that makes it passable. Wired into `ci` after `build`.
```

**Files staged:** `scripts/check-rendering.mjs`, `package.json`

---

## Verification sequence (checked)

Run top to bottom; each line is the command, its purpose follows.

1. **The refactor is behaviour-neutral.**

   ```powershell
   npm run test -- tests/unit/platform/route-lane.test.ts tests/unit/gateway/locale-rewrite-filter.test.ts tests/unit/platform/lane-manifest.test.ts
   ```

   All three suites green, with the first two files unchanged. This is Task 1's whole acceptance.

2. **Grep the retired lists are gone.** Confirm no second copy survives:

   ```powershell
   Select-String -Path "src/modules/gateway/filters/locale-rewrite-filter.ts" -Pattern "NON_LOCALIZED_PREFIXES"
   ```

   Expected: **no output** (the constant now lives only in `lane-manifest.json`/`lane-manifest.ts`).

3. **Types and lint.**

   ```powershell
   npm run typecheck ; npm run lint
   ```

   Exit 0 for both.

4. **The gate reads a real route table.**

   ```powershell
   npm run build ; npm run render:check
   ```

   The build reports the same route table Phase 1 graduated on; the gate prints its advisory report and
   **exits 0**.

5. **Sanity-check the gate actually sees the known violations.** Confirm the report names the three
   routes §10 predicts — `/`, `/topics`, and the shared-chrome read on the Lane A routes:

   ```powershell
   npm run render:check | Select-String -Pattern "^! /"
   ```

   Expected: `! / (lane B) …`, `! /topics (lane B) …`, and `! /scholars (lane A) …` among the hits —
   the shared `consumer-shell-server.tsx` viewer read is the common cause, which is the Phase 3 work.

6. **Coverage stays above the thresholds.** The new module is exercised by step 1; confirm the CI run:

   ```powershell
   npm run test:ci
   ```

   Exit 0 (thresholds `statements 66 / branches 53 / functions 61 / lines 66`).

7. **The whole gate.**

   ```powershell
   npm run ci
   ```

   Exit 0 — `lint → typecheck → test:ci → build → render:check → docs:check`. This is the release gate
   for both tasks.

8. **Docs integrity.** The new plan is link-checked but not index-gated; confirm the links resolve:

   ```powershell
   npm run docs:check
   ```

   Exit 0.

9. **Push.**

   ```powershell
   git push
   ```

   Expected: the two commits land on `origin/development`. (GitHub may again report the bypassed
   pull-request rule for `development` — a heads-up, not a failure.)

## Roadmap: Phases 3–6 (not decomposed to task bodies)

Carried here as a sequenced roadmap, for the same reason Phase 1 carried Phases 2–6: each is
decomposed to full fidelity once the phase before it has a measured after-image.

- **Phase 3** — the phase that makes Phase 2's gate passable. Per-lane cookie removal
  (`/`, `/topics`, `/content/[id]`, `/u/[id]` lose their page-level viewer reads); ISR plus the custom
  `cacheHandler` backed by Redis + R2 (§6.1); the shell split — `consumer-shell-server.tsx` becomes a
  cached shell plus client islands (§7.3, §7.4); the gate graduates to enforcing (`ENFORCING = true`)
  and the §10 cache-safety test lands. *This is ADR-012's Phase 2a + 2b + 2c.*
- **Phase 4** — Worker edge delivery, R2 artifacts, tiered cache, fail-open to origin (§8; spec §11
  row 4). *This is ADR-012's Phase 3.*
- **Phase 5** — outbox, invalidation subscriber, request coalescing, reconciliation sweep (§6.2,
  spec §11 row 5).
- **Phase 6** — media: content addressing, playlist/segment split, public and gated prefixes,
  token-bounded gating, range passthrough (§8; spec §11 row 6).

§12 is the standing caution: the majority of the benefit is Phases 0–3, and Phases 4–6 are real
operational surface that can be deferred indefinitely without invalidating anything before them.
