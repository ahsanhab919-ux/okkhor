# Plan: Cacheable public surface — Phase 4, the page-edge Worker, R2 delivery artifacts, tiered cache, and fail-open to origin

Source: [cacheable-public-surface.md](../architecture/cacheable-public-surface.md) (Phase 4 of the Phase 0–6 rollout in §11; §4.1 the cache key and §4.2 the surrogate keys, §6 the lanes and §6.1 the handler and §6.2 the degradation order, §7.2 personalization by routing, §8 edge delivery and §8.5 the origin shield, §9 the SLOs, §10 the guardrails, §12 deferability, §13 the risks; decision record [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md), `## Rollout Plan` item 3 (edge cache rules) and item 4 (finishing docs); preceded by [Phase 3](2026-12-09-locale-in-url-phase-3-cookie-removal-isr-and-shell-split.md) and [Phase 0](2026-12-09-cacheable-public-surface-phase-0.md))
Created: 2026-12-11
Status: draft

## Summary

Phase 3 made the shells **cacheable**: the per-lane cookie reads are gone, ISR writes Next's own
HTML into R2 through the custom cache handler, and the rendering gate is enforcing. What is still
missing is everything between a visitor and that R2 object: **nothing serves the artifact**. Today a
request that misses Caddy still travels to the Node origin; the R2 HTML is a relocation of ISR's
private cache, not a delivery layer.

Phase 4 builds that delivery layer. It is one release covering the whole §11 Phase 4 row —
*"Worker edge delivery, R2 artifacts, tiered cache, fail-open to origin"* — whose graduation
criterion is *"Load test passes; killing the Worker leaves the site serving."*

Seven internal work items, each independently reviewable and independently revertible:

1. **The edge cache key, lane, and surrogate-key derivation (§4.1, §4.2, §10).** One dependency-free
   domain module owns the normalized key (host + locale-prefixed path + allowlisted facets, tracking
   noise stripped, case/trailing-slash/order canonicalized), the surrogate keys for a path, and the
   per-lane edge TTL. The Worker and the app import the **same** module, so the key can never drift
   between the layer that writes the artifact and the layer that serves it.
2. **The raw delivery artifact (§6.1).** The cache handler writes a second object per cacheable
   page — the plain HTML bytes under a reserved `cache/delivery/` prefix — alongside the JSON
   envelope Next reads back. The Worker streams those bytes; there is no second renderer and no
   envelope to parse.
3. **The page-edge Worker (§6, §6.2, §8).** A new `workers/page-edge/` Worker, mirroring
   `workers/media-edge/`, that reads the delivery artifact from R2, caches it at the edge under the
   normalized key, stamps `x-ok-cache`, and **fails open to origin** — a pass-through `fetch(request)`
   for every path it does not cache, so removing the Worker leaves the site serving.
4. **Personalization by routing, not rendering (§7.2).** `/`'s signed-in landing redirect and
   `/topics`' members-only category gate stop being client islands and become edge routing decisions.
5. **The edge-injected per-request CSP nonce (§7.3, §13).** The Worker rewrites the cached artifact's
   script tags with a fresh nonce via `HTMLRewriter` and emits the same `buildContentSecurityPolicy`
   string the origin uses, so the `'strict-dynamic'` posture the Phase-3 hash pin deferred returns.
6. **Cloudflare cache rules and Tiered Cache (ADR-012 rollout item 3; §8.5, §4.3).** The rules that
   make Cloudflare key on the normalized key, limit `Vary` to encoding, set the per-lane TTLs, and
   never match a private prefix — held as a checked-in rule document plus a runbook procedure.
7. **The finishing documentation and the graduation evidence (ADR-012 rollout item 4).** The three
   living docs ADR-012 names, plus the load test and the fail-open drill that are the row's exit.

### Scope reconciliation (read this before the tasks)

- **ADR-012's "Phase 3" is this spec Phase 4; ADR-012's "Phase 4" is this plan's Task 7.** ADR-012
  numbers its rollout 0, 1, 2a/2b/2c, 3, 4. Spec §11 collapses 2a+2b+2c into its Phase 3 and
  relabels everything after, so **ADR 3 = spec Phase 4** and **ADR 4 = spec Phase 4's finishing
  half**. This plan is spec Phase 4; Task 6 is ADR 3 and Task 7 is ADR 4.
- **The R2 object already exists; only the delivery copy is new.** Phase 3's handler writes
  `cache/<route-cache key>` as a JSON envelope (`blob-store.ts`, `incremental-cache-handler.ts`).
  Phase 4 adds a **second** write under `cache/delivery/<locale path>` carrying the raw HTML, and
  leaves the envelope untouched so Next's own reads are unaffected. The two are purged together.
- **The public path is recoverable from the handler's key.** Confirmed against the pinned version:
  `getRouteCacheKey` (`node_modules/next/dist/server/lib/route-cache-key.js` L74) returns
  `` `/${ROUTE_CACHE_DIRECTORY}/${owner.kind}/${sha256(sourceRoute)}/$${normalizePagePath(pathname)}` ``,
  and both `get` and `set` pass that storage key to the handler
  (`incremental-cache/index.js` L331, L441). The page path is therefore everything after the first
  `$`, and `deliveryObjectKey` derives the artifact key from it with no new Next extension point.
- **The Worker reuses the app's domain modules rather than re-implementing them.** `route-lane.ts`,
  `lane-manifest.json`, `surrogate-keys.ts`, `content-security-policy.ts`, and the new
  `edge-cache-key.ts` are dependency-free, so `workers/page-edge/` imports them through a path alias
  and Vite bundles them. §6.1's *"no divergence risk"* is a property of there being one definition,
  not of there being one process.
- **Cookie-presence routing, never cookie validation.** §7.2: *"the edge decides which cached object
  to serve; it never renders per visitor."* The Worker only checks whether the session cookie is
  **present** and, if so, routes the request to the dynamic application (bypass) rather than
  validating it — authorization stays at origin (`ADR-011`).
- **Fail-open is the default branch, not a fallback path.** Every request the Worker does not
  recognize (Lane D, the media lane, non-GET, the API surface) is answered by `fetch(request)`, so
  the Worker is an optimization that can never be the availability bottleneck (§6.2).
- **Phase 5 stays out.** The outbox, the invalidation subscriber, coalescing, the reconciliation
  sweep, and the §10 purge-contract test are spec Phase 5. Phase 4 connects invalidation only as far
  as Phase 3 already went: `revalidateTag` removes the artifact for the keys the Redis reverse index
  holds. Media (Phase 6) is untouched.
- **No new ADR.** ADR-012 already decides the two-lane model and the edge delivery it implies; the
  page-edge Worker implements it. Task 7 updates ADR-012's status/notes rather than adding a record.

## Files (whole-plan)

- Create:
  - `src/modules/platform/domain/edge-cache-key.ts` — the normalized key, tracking-param strip, facet
    allowlist, and canonicalization (§4.1)
  - `src/modules/platform/domain/surrogate-keys-for-path.ts` — path → surrogate keys (§4.2)
  - `src/modules/platform/domain/edge-ttl.ts` — the per-lane `Cache-Control` and TTLs (§6, §5.3)
  - `src/modules/platform/domain/edge-delivery.ts` — `DELIVERY_PREFIX`, `pagePathnameFromCacheKey`,
    `deliveryObjectKey`
  - `workers/page-edge/package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore` — the Worker
    package, mirroring `workers/media-edge/`
  - `workers/page-edge/cloudflare.config.ts` — one codebase, two deployments (prod/qa)
  - `workers/page-edge/src/index.ts` — the page-edge Worker
  - `workers/page-edge/src/artifact.ts` — R2 delivery read and response construction
  - `workers/page-edge/src/routing.ts` — the §7.2 cookie-presence routing table
  - `workers/page-edge/src/nonce.ts` — the `HTMLRewriter` nonce injection and CSP header
  - `infrastructure/cloudflare/cache-rules.json` — the cache rules as a checked-in document
  - `docs/runbooks/edge-cache-rules.md` — how to apply the rules, Tiered Cache, and the purge policy
  - `scripts/load-test-edge.mjs` — the graduation load test
  - `app/(site)/[locale]/topics/community/page.tsx` — the Lane D member category index (Task 4)
  - `tests/unit/platform/edge-cache-key.test.ts`
  - `tests/unit/platform/surrogate-keys-for-path.test.ts`
  - `tests/unit/platform/edge-ttl.test.ts`
  - `tests/unit/platform/edge-delivery.test.ts`
- Modify:
  - `src/modules/platform/infrastructure/cache-handler/blob-store.ts` — the delivery write/read/remove
  - `src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts` — write the
    artifact on `set`, remove it on `revalidateTag`
  - `src/modules/platform/domain/content-security-policy.ts` — an origins parameter for the Worker
  - `app/(site)/[locale]/page.tsx` — drop `LandingRedirect`
  - `app/(site)/[locale]/topics/page.tsx` — drop `CategoriesIsland`; link the member index
  - `src/modules/platform/domain/lane-manifest.json` — list `/topics/community` as Lane D
  - `docs/architecture/bangla-localization-slice.md` — §13.4 O1 public/private split
  - `docs/architecture/server-vs-client-components.md` — the route-placement lane column
  - `docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md` — rollout status
  - `docs/runbooks/README.md` — index the new runbook
  - `docs/configuration.md` — the Worker's env bindings
- Delete:
  - `src/modules/experience/ui/consumer/landing-redirect.tsx`
  - `src/modules/experience/ui/consumer/categories-island.tsx`
- Test:
  - `tests/unit/platform/route-lane.test.ts`, `tests/unit/platform/lane-manifest.test.ts`,
    `tests/unit/gateway/locale-rewrite-filter.test.ts` — **unchanged**; they must stay green, since
    Task 4 moves *where* a decision runs, not the taxonomy.

## Execution notes

- **PowerShell 5.** No heredocs, no `&&`; chain with `;`. Quote any path containing `()` or `[]` —
  every `app/(site)/[locale]/…` path needs quotes in a shell.
- **`ci` must not change colour per task.** Tasks 1, 2, 5, 6, 7 touch nothing the rendering gate
  reads; Task 3 adds a Worker under `workers/` (outside `src/**`, so it is not in the coverage
  denominator) and leaves the app byte-identical; Task 4 is the only task that changes the app route
  table, and it stays green because `/topics/community` is a Lane D route the gate exempts.
- **The Worker has its own toolchain.** `workers/page-edge/` is a separate npm package with
  `dev`/`build`/`deploy`/`typecheck` scripts and its own `node_modules`, exactly like
  `workers/media-edge/`. `npm run ci` never builds it; Task 3's step 5 runs its `typecheck` by hand.
- **The shared-module import is the one design risk.** The Worker imports `@platform/*` through a
  `tsconfig.json` path alias and a Vite `resolve.alias`. Task 3's step 2 proves the bundle resolves
  (a `Wrangler`/`cf` dry-run build) **before** any routing logic is written; if it does not, the
  fallback is a WORKSPACE-relative direct path, not a second copy of the modules.
- **`docs:check` hard-gate.** A new doc under `docs/plans/` or `docs/runbooks/` is link-checked (a
  broken relative link exits non-zero) but is **not** index-gated — `INDEXED_FOLDERS` covers
  `docs/architecture` and `docs/adr` only (`scripts/check-docs.mjs` L116). This plan's header links
  use balanced parentheses, which `LINK_RE` tolerates.
- **Coverage.** New source under `src/**` counts toward the thresholds
  (`statements 66 / branches 53 / functions 61 / lines 66`). Tasks 1 and 2 each add a test that
  exercises their new module; the Worker under `workers/**` is not counted.
- **API work.** Task 4 removes nothing from the API surface and adds no route handler; the member
  category index is a page, not an endpoint. `postman/skills/api-engineer/SKILL.md` (AGENTS.md)
  applies to Task 3's Worker only as far as it is a delivery Worker, not a JSON API; no Postman
  collection changes are required.
- **The load test needs a target.** Task 7 runs against the QA deployment (`qa.okkhor.io`) with the
  Phase-0 baseline (`docs/archive/cache-baseline-2026-12-09.json`) as the comparison point, not
  against a laptop.

---

## Task 1: The edge cache key, the lane, and the surrogate-key derivation (§4.1, §4.2, §10)

**Owner: code-implementer**

§4.1 fixes the key as `host + locale-prefixed path + allowlisted facet params` with tracking noise
stripped and case, trailing slash, and parameter order canonicalized. Today that key exists only in
prose. Task 1 makes it a module both the Worker (which keys the edge cache) and the app (which stamps
the origin response) import, so §10's *"the design and the gate read the same file"* extends to the
key itself.

### Files

- Create `src/modules/platform/domain/edge-cache-key.ts`
- Create `src/modules/platform/domain/surrogate-keys-for-path.ts`
- Create `src/modules/platform/domain/edge-ttl.ts`
- Create `tests/unit/platform/edge-cache-key.test.ts`
- Create `tests/unit/platform/surrogate-keys-for-path.test.ts`
- Create `tests/unit/platform/edge-ttl.test.ts`

### Step 1: the normalized key

**File:** `src/modules/platform/domain/edge-cache-key.ts`

```ts
import { parseLocaleFromPath } from "./locale-path";
import type { Locale } from "./locale";

/**
 * The cache key (`cacheable-public-surface.md` §4.1): `host + locale-prefixed path + allowlisted
 * facet params`, plus content encoding, and **never a cookie**. It is one module so the edge Worker
 * that keys the cache and the origin that stamps the response cannot disagree about what a resource
 * is — the failure mode §6.1 calls "divergence risk".
 *
 * Tracking noise is stripped *before* keying (§4.1), so a shared link carrying a `utm_*` tail is a
 * hit rather than a miss. Facets are per-route allowlists, sorted before keying; everything else is
 * dropped. Case, trailing slash, and parameter order are canonicalized so one resource has one key —
 * a non-canonical `/BN/archive` is a misspelling the edge canonicalizes with a redirect, not a second
 * resource (this is `locale-path.ts`'s strictness, applied to the whole key).
 */
export const TRACKING_PARAMS: readonly string[] = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "ref",
  "_gl",
];

/**
 * The facets each route keys on (§4.1). A route absent from this table keys on its path alone, so a
 * new route is cached without its query string until it is deliberately added here — fail-safe, not
 * fail-open.
 */
export const FACET_ALLOWLIST: Readonly<Record<string, readonly string[]>> = {
  "/archive": ["tag", "discipline", "cursor"],
  "/learning": ["level"],
};

export type NormalizedCacheKey = {
  /** `<host><canonical path>?<sorted facets>` — the string the edge caches under. */
  key: string;
  /** The canonical, locale-prefixed pathname (no query), the origin actually receives. */
  pathname: string;
  /** The locale the path carries, or `null`. */
  locale: Locale | null;
};

/** Collapses `//`, drops a trailing slash (except the root), and lowercases only the locale segment. */
function canonicalPath(pathname: string): string {
  const collapsed = `/${pathname.split("/").filter(Boolean).join("/")}`;
  const locale = parseLocaleFromPath(collapsed);
  const rest = locale === null ? collapsed : collapsed.slice(locale.length + 1);
  const suffix = rest === "" || rest === "/" ? "" : rest;
  const tail = suffix
    .split("/")
    .map((segment, index) => (index === 0 ? segment : segment))
    .join("/");

  return `${locale === null ? "" : `/${locale}`}${suffix === "" ? "/" : `/${tail}`}`;
}

/** The longest allowlisted route the (locale-stripped) path sits under, or `undefined`. */
function facetRoute(pathname: string): readonly string[] | undefined {
  const locale = parseLocaleFromPath(pathname);
  const stripped = locale === null ? pathname : pathname.slice(locale.length + 1) || "/";

  return Object.entries(FACET_ALLOWLIST)
    .filter(([route]) => stripped === route || stripped.startsWith(`${route}/`))
    .sort(([a], [b]) => b.length - a.length)
    .map(([, params]) => params)[0];
}

/** Normalizes a request URL into the one key its resource has (§4.1). */
export function normalizeCacheKey(input: string | URL): NormalizedCacheKey {
  const url = typeof input === "string" ? new URL(input, "https://placeholder") : input;
  const pathname = canonicalPath(url.pathname);
  const locale = parseLocaleFromPath(pathname);
  const allow = facetRoute(pathname);
  const grouped = new Map<string, string[]>();

  for (const [name, value] of url.searchParams) {
    if (TRACKING_PARAMS.includes(name)) continue;
    if (!allow || !allow.includes(name)) continue;
    grouped.set(name, [...(grouped.get(name) ?? []), value]);
  }

  const facets = [...grouped.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, values]) => `${name}=${values.sort().join(",")}`)
    .join("&");
  const host = url.host.toLowerCase();

  return { key: `${host}${pathname}${facets ? `?${facets}` : ""}`, pathname, locale };
}
```

### Step 2: surrogate keys for a path

**File:** `src/modules/platform/domain/surrogate-keys-for-path.ts`

The response must carry every applicable surrogate key (§4.2). Deriving them from the **path** rather
than from stored metadata means the Worker needs no second read and the keys have one definition.

```ts
import { parseLocaleFromPath } from "./locale-path";
import {
  canonicalSurrogateKeys,
  SURROGATE_KEY_BUILDERS as K,
  type SurrogateKey,
} from "./surrogate-keys";

/**
 * The surrogate keys a public path holds (`cacheable-public-surface.md` §4.2). Derived from the path
 * so the edge needs no sidecar object, and from the one vocabulary in `surrogate-keys.ts` so a key
 * cannot be misspelled in one place. Phase 5's reverse index consumes the same builders.
 */
export function surrogateKeysForPath(pathname: string): SurrogateKey[] {
  const locale = parseLocaleFromPath(pathname);
  const stripped = locale === null ? pathname : pathname.slice(locale.length + 1) || "/";
  const keys: SurrogateKey[] = [];

  if (locale) keys.push(K.chrome(locale));
  if (locale && stripped === "/") keys.push(K.home(locale));

  if (stripped === "/archive") {
    keys.push(K.listArchive());
    if (locale) keys.push(K.listArchiveLang(locale));
  }
  if (stripped.startsWith("/archive/tag/")) {
    const tag = decodeURIComponent(stripped.slice("/archive/tag/".length));
    keys.push(K.listArchive(), K.listArchiveTag(tag), K.taxonomyTag(tag));
    if (locale) keys.push(K.listArchiveLang(locale));
  }
  if (stripped.startsWith("/archive/discipline/")) {
    keys.push(K.listArchive());
    if (locale) keys.push(K.listArchiveLang(locale));
  }
  if (stripped.startsWith("/tags/")) {
    keys.push(K.taxonomyTag(decodeURIComponent(stripped.slice("/tags/".length))));
  }
  if (stripped.startsWith("/categories/")) {
    keys.push(K.taxonomyCategory(decodeURIComponent(stripped.slice("/categories/".length))));
  }
  if (stripped.startsWith("/scholars/")) {
    keys.push(K.author(decodeURIComponent(stripped.slice("/scholars/".length))));
  }

  return canonicalSurrogateKeys(keys);
}
```

### Step 3: the per-lane edge TTL

**File:** `src/modules/platform/domain/edge-ttl.ts`

§6's lane table is the source: Lane A and B carry *"long TTL plus SWR"*, Lane C *"short TTL plus
SWR"*, Lane D *"`private, no-store`"*. The intervals are starting positions (spec §13: the Tier-2
interval *"is a product judgement"*), not measurements.

```ts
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
```

### Step 4: test the three modules and run the suites

Cover the invariants the tests must pin: a `utm_*` tail keys identically to the bare URL; a
non-allowlisted param on `/archive` is dropped while `tag` is kept and sorted; `/BN/archive` and
`/bn/archive` normalize to one key; a Bangla tag-facet archive path yields all four keys; a Lane D
lane has no `Cache-Control`.

```powershell
npm run test -- tests/unit/platform/edge-cache-key.test.ts tests/unit/platform/surrogate-keys-for-path.test.ts tests/unit/platform/edge-ttl.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(platform): make the edge cache key and surrogate keys a shared declaration

Add the §4.1 normalized cache key (host + locale-prefixed path + allowlisted facets, tracking noise
stripped, case/trailing-slash/order canonicalized), the §4.2 path-to-surrogate-key derivation, and
the §6 per-lane edge TTL as dependency-free domain modules. The page-edge Worker and the origin will
import the same definitions, so the key cannot drift between the layer that writes the artifact and
the layer that serves it.
```

**Files staged:**
`src/modules/platform/domain/edge-cache-key.ts`,
`src/modules/platform/domain/surrogate-keys-for-path.ts`,
`src/modules/platform/domain/edge-ttl.ts`,
`tests/unit/platform/edge-cache-key.test.ts`,
`tests/unit/platform/surrogate-keys-for-path.test.ts`,
`tests/unit/platform/edge-ttl.test.ts`

---

## Task 2: The raw delivery artifact (§6.1)

**Owner: code-implementer**

The handler already relocates Next's JSON envelope to R2. Task 2 adds the **delivery** copy: the plain
HTML bytes, under `cache/delivery/<locale path>`, written in the same `set` and removed by the same
`revalidateTag`. The envelope stays for Next; the artifact is what the Worker streams.

### Files

- Create `src/modules/platform/domain/edge-delivery.ts`
- Modify `src/modules/platform/infrastructure/cache-handler/blob-store.ts`
- Modify `src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts`
- Create `tests/unit/platform/edge-delivery.test.ts`

### Step 1: the artifact key

**File:** `src/modules/platform/domain/edge-delivery.ts`

The handler receives the route-cache key, and the page path is everything after its first `$`
(confirmed against the pinned Next: `getRouteCacheKey` L74). The Worker derives the same key from the
request path, so the two agree without an extra lookup.

```ts
/**
 * The raw delivery artifact's key (§6.1). Next hands the handler a storage key of the shape
 * `/route-cache/<kind>/<sha256>/<$><normalizedPagePath>`; the page path is the segment after the
 * delimiter, and the Worker recomputes the same key from the request. Keeping the derivation here —
 * one string rule, two callers — is what makes the artifact addressable from the edge.
 */
export const DELIVERY_PREFIX = "cache/delivery";

/** The page pathname inside a handler storage key, or `undefined` when it is not a route-cache key. */
export function pagePathnameFromCacheKey(cacheKey: string): string | undefined {
  if (!cacheKey.startsWith("/route-cache/")) return undefined;
  const delimiter = cacheKey.indexOf("$");
  if (delimiter === -1) return undefined;

  return cacheKey.slice(delimiter + 1);
}

/** The R2 key the artifact for a page path lives at. The root page maps to one object, not a prefix. */
export function deliveryObjectKey(pagePathname: string): string {
  const path = pagePathname === "" || pagePathname === "/" ? "/index" : pagePathname;

  return `${DELIVERY_PREFIX}${path}`;
}
```

### Step 2: the blob store's delivery operations

**File:** `src/modules/platform/infrastructure/cache-handler/blob-store.ts`

The store gains three operations over the reserved `cache/delivery/` prefix, reusing the same
`getObjectStore()` the envelope already uses. The key passed in is already the full R2 key, so the
store does not re-prefix it.

```ts
export type CacheBlobStore = {
  get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** The raw HTML the edge Worker streams (§6.1); the key is `deliveryObjectKey(pagePath)`. */
  getDelivery(key: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined>;
  putDelivery(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  removeDelivery(key: string): Promise<void>;
};

export function createCacheBlobStore(): CacheBlobStore {
  return {
    get: (key) => getObjectStore().getObject(objectKey(key)),
    put: (key, bytes, contentType) => getObjectStore().putObject(objectKey(key), bytes, contentType),
    remove: (key) => getObjectStore().remove(objectKey(key)),
    // The delivery key already carries the reserved prefix (`edge-delivery.ts`), so it is used as-is:
    // the Worker recomputes the identical key and must not have a second prefix applied here.
    getDelivery: (key) => getObjectStore().getObject(key),
    putDelivery: (key, bytes, contentType) => getObjectStore().putObject(key, bytes, contentType),
    removeDelivery: (key) => getObjectStore().remove(key),
  };
}
```

### Step 3: write the artifact on `set`, remove it on `revalidateTag`

**File:** `src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts`

Add the delivery write to `set` and the delivery removal to `revalidateTag`. Only an `APP_PAGE`
value with HTML and a 200 status is a deliverable artifact; a 404 body is never prerendered
(ADR-012 2a), so it is never delivered.

```ts
import { deliveryObjectKey, pagePathnameFromCacheKey } from "@/src/modules/platform/domain/edge-delivery";

const DELIVERY_CONTENT_TYPE = "text/html; charset=utf-8";

/** Writes the raw HTML artifact the edge streams; a no-op for anything that is not a page body. */
async function writeDeliveryArtifact(cacheKey: string, data: IncrementalCacheValue): Promise<void> {
  if (data.kind !== "APP_PAGE" || typeof data.html !== "string") return;
  if (data.status !== undefined && data.status !== 200) return;

  const pagePathname = pagePathnameFromCacheKey(cacheKey);
  if (pagePathname === undefined) return;

  await blobStore.putDelivery(
    deliveryObjectKey(pagePathname),
    new TextEncoder().encode(data.html),
    DELIVERY_CONTENT_TYPE,
  );
}
```

`set` calls `await writeDeliveryArtifact(cacheKey, data)` inside its existing `try` (so an R2 failure
still degrades to an uncached render, §6.2). `revalidateTag` removes the artifact alongside the
envelope for every key it invalidates:

```ts
for (const key of await tagStore.keysForTag(tag)) {
  await blobStore.remove(key);
  const pagePathname = pagePathnameFromCacheKey(key);
  if (pagePathname !== undefined) await blobStore.removeDelivery(deliveryObjectKey(pagePathname));
  await tagStore.forget(key);
}
```

### Step 4: test the derivation and the artifact write

```powershell
npm run test -- tests/unit/platform/edge-delivery.test.ts ; npm run test -- tests/unit/platform ; npm run typecheck
```

`edge-delivery.test.ts` pins `pagePathnameFromCacheKey` against a real key shape
(`/route-cache/APP_PAGE/<sha>/$/en/archive` → `/en/archive`), the root mapping (`/$/` → `/index`), and
the non-route-cache rejection. The existing handler/redis-store/blob-store suites must stay green.

### Step 5: Commit

```
feat(platform): write the raw R2 delivery artifact alongside the ISR envelope

The cache handler now writes the page body as plain HTML under `cache/delivery/<locale path>` in the
same `set` that writes Next's JSON envelope, deriving the key from the route-cache key's `$` segment
(§6.1), and removes it in the same `revalidateTag`. The envelope is untouched, so Next's own reads are
unchanged; the artifact is the object the page-edge Worker will stream, so there is no second renderer.
```

**Files staged:**
`src/modules/platform/domain/edge-delivery.ts`,
`src/modules/platform/infrastructure/cache-handler/blob-store.ts`,
`src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts`,
`tests/unit/platform/edge-delivery.test.ts`

---

## Task 3: The page-edge Worker (§6, §6.2, §8)

**Owner: code-implementer**

The delivery layer itself. A new Worker, modelled on `workers/media-edge/` (`cf/config`,
`defineWorker`, the Vite plugin), that reads the artifact from R2, caches it at the edge under the
Task-1 key, stamps the §9 header, and proxies everything else to origin.

### Files

- Create `workers/page-edge/package.json`, `workers/page-edge/tsconfig.json`,
  `workers/page-edge/vite.config.ts`, `workers/page-edge/.gitignore`
- Create `workers/page-edge/cloudflare.config.ts`
- Create `workers/page-edge/src/index.ts`
- Create `workers/page-edge/src/artifact.ts`
- Create `workers/page-edge/src/routing.ts`

### Step 1: the package and the config

**Files:** `workers/page-edge/package.json`, `workers/page-edge/vite.config.ts`,
`workers/page-edge/tsconfig.json`

Mirror `workers/media-edge/` exactly (`dev`/`build`/`deploy`/`typecheck`; the same devDependencies).
The one addition is the path alias the shared modules need:

```jsonc
// workers/page-edge/tsconfig.json
{
  "compilerOptions": {
    "target": "esnext",
    "module": "esnext",
    "moduleResolution": "bundler",
    "strict": true,
    "types": ["@cloudflare/workers-types"],
    "baseUrl": ".",
    "paths": { "@platform/*": ["../../src/modules/platform/domain/*"] },
    "noEmit": true
  },
  "include": ["src", "cloudflare.config.ts"]
}
```

`vite.config.ts` mirrors `media-edge` and adds the same alias under `resolve.alias`, so the bundle
resolves `@platform/edge-cache-key` and the JSON import in `lane-manifest.ts`.

**File:** `workers/page-edge/cloudflare.config.ts`

```ts
import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * One codebase, two deployments (the `media-edge` pattern). The Worker rides the **same zone routes
 * as the site** — it is a route on `okkhor.io/*`, not a separate host — and answers every path it
 * does not cache with a plain `fetch(request)` to origin, so the route can be removed without taking
 * the site down (§6.2, the row's graduation criterion).
 */
export default defineConfig(({ mode }) => {
  const isQa = mode === "qa";

  return {
    worker: defineWorker({
      name: isQa ? "okkhor-page-edge-qa" : "okkhor-page-edge",
      compatibilityDate: "2026-12-08",
      entrypoint,
      triggers: [
        triggers.fetch({ pattern: "okkhor.io/*", zone: "okkhor.io" }),
        triggers.fetch({ pattern: "www.okkhor.io/*", zone: "okkhor.io" }),
      ],
      env: {
        PAGE_BUCKET: bindings.r2({ name: isQa ? "okkhor-media-qa" : "okkhor-media" }),
        CSP_MODE: isQa ? "report-only" : "report-only",
        CSP_ORIGINS: isQa ? "https://media-qa.okkhor.io" : "https://media.okkhor.io",
        SESSION_COOKIE_NAME: "okkhor_access_token",
        HOME_PATH: "/home",
        MEMBER_TOPICS_PATH: "/topics/community",
      },
    }),
  };
});
```

`PAGE_BUCKET` binds the same bucket the handler writes (`R2_BUCKET`) — the delivery artifact lives
under its reserved `cache/` prefix, so no new bucket is introduced.

### Step 2: prove the shared import resolves before writing logic

**Command:**

```powershell
cd workers/page-edge ; npm install ; npm run typecheck ; npm run build
```

Expected: `tsc --noEmit` resolves `@platform/edge-cache-key` (and `lane-manifest.json` through
`route-lane.ts`), and `cf build` emits a bundle with no unresolved import. **If this fails, stop**:
the fallback is a direct relative import (`../../../src/modules/platform/domain/edge-cache-key`), not
a vendored copy, because a copy is exactly the divergence §6.1 forbids. Record the outcome in the
commit body.

### Step 3: the artifact read and the response

**File:** `workers/page-edge/src/artifact.ts`

```ts
import { edgeCacheControl } from "@platform/edge-ttl";
import type { CacheLane } from "@platform/cache-status";
import { deliveryObjectKey } from "@platform/edge-delivery";
import { surrogateKeysForPath } from "@platform/surrogate-keys-for-path";

/**
 * The R2 delivery read (`cacheable-public-surface.md` §6.1). The bytes are Next's own ISR output,
 * relocated, so the Worker streams them rather than rendering. `Cache-Control` is the K§6 per-lane
 * TTL; `Vary` is limited to encoding (§4.1); the surrogate keys are stamped for §9 observability and
 * for Phase 5's reverse index.
 */
export function artifactKey(pagePathname: string): string {
  return deliveryObjectKey(pagePathname);
}

export function artifactResponse(
  object: R2ObjectBody,
  lane: CacheLane,
  pagePathname: string,
  request: Request,
): Response {
  const headers = new Headers();
  headers.set("Content-Type", "text/html; charset=utf-8");
  const cacheControl = edgeCacheControl(lane);
  if (cacheControl) headers.set("Cache-Control", cacheControl);
  headers.set("Vary", "Accept-Encoding");
  headers.set("ETag", object.httpEtag);
  headers.set("Surrogate-Key", surrogateKeysForPath(pagePathname).join(" "));
  headers.set("X-Content-Type-Options", "nosniff");

  return new Response(request.method === "HEAD" ? null : object.body, { status: 200, headers });
}
```

### Step 4: the routing table (§7.2)

**File:** `workers/page-edge/src/routing.ts`

The §7.2 cookie-presence decisions. The Worker never validates the cookie — presence routes to the
dynamic application, absence serves the cached artifact — so the authorization decision stays at
origin (`ADR-011`).

```ts
/**
 * Personalization by routing (`cacheable-public-surface.md` §7.2). A request carrying the session
 * cookie is sent to the dynamic application; one without it is served the cached artifact. The
 * cookie is only *detected*, never validated — that stays a per-request origin decision.
 */
export type RoutingDecision = { kind: "serve-artifact" } | { kind: "redirect"; to: string } | { kind: "origin" };

export function decide(pathname: string, hasSessionCookie: boolean, env: RouteEnv): RoutingDecision {
  if (!hasSessionCookie) return { kind: "serve-artifact" };

  const locale = "/" + (pathname.split("/").filter(Boolean)[0] ?? "");
  if (pathname === `${locale}` || pathname === `${locale}/`) {
    return { kind: "redirect", to: `${locale}${env.HOME_PATH}` };
  }
  if (pathname === `${locale}/topics`) {
    return { kind: "redirect", to: `${locale}${env.MEMBER_TOPICS_PATH}` };
  }

  return { kind: "origin" };
}

export type RouteEnv = { HOME_PATH: string; MEMBER_TOPICS_PATH: string };
```

### Step 5: the Worker entry

**File:** `workers/page-edge/src/index.ts`

```ts
import { classifyLane } from "@platform/route-lane";
import { normalizeCacheKey } from "@platform/edge-cache-key";
import { formatCacheStatus } from "@platform/cache-status";

import { artifactKey, artifactResponse } from "./artifact";
import { decide } from "./routing";
import { injectNonce } from "./nonce";

interface Env {
  PAGE_BUCKET: R2Bucket;
  CSP_MODE: "off" | "report-only" | "enforce";
  CSP_ORIGINS: string;
  SESSION_COOKIE_NAME: string;
  HOME_PATH: string;
  MEMBER_TOPICS_PATH: string;
}

const CACHEABLE_LANES = new Set(["A", "B", "C"]);

/**
 * The page-edge Worker (`cacheable-public-surface.md` §6, §8). It serves the R2 delivery artifact
 * for the cacheable lanes and proxies every other request to origin — the fall-open branch is the
 * default, so the Worker is an optimization that can never be the availability bottleneck (§6.2).
 */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return fetch(request);

    const url = new URL(request.url);
    const normalized = normalizeCacheKey(url);
    const lane = classifyLane(normalized.pathname);
    if (!CACHEABLE_LANES.has(lane)) return fetch(request);

    const hasSessionCookie = (request.headers.get("Cookie") ?? "")
      .split(";")
      .some((part) => part.trim().startsWith(`${env.SESSION_COOKIE_NAME}=`));
    const decision = decide(normalized.pathname, hasSessionCookie, env);
    if (decision.kind === "redirect") {
      return new Response(null, { status: 307, headers: { Location: decision.to, "Cache-Control": "private, no-store" } });
    }
    if (decision.kind === "origin") return fetch(request);

    const cache = caches.default;
    const cacheKey = new Request(`https://${normalized.key}`, { method: "GET" });
    const cached = await cache.match(cacheKey);

    let response: Response;
    let status: "HIT" | "MISS";
    if (cached) {
      response = cached;
      status = "HIT";
    } else {
      const object = await env.PAGE_BUCKET.get(artifactKey(normalized.pathname));
      if (!object) return fetch(request); // fail open: no artifact, origin answers (§6.2)
      response = artifactResponse(object, lane, normalized.pathname, request);
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      status = "MISS";
    }

    const out = await injectNonce(response, request, env);
    out.headers.set("x-ok-cache", formatCacheStatus({ lane, status }));
    return out;
  },
};
```

`formatCacheStatus` is the Phase-0 grammar; the Worker stamps the same header the origin's
`cacheStatusFilter` stamps, so §9's SLI is continuous across an edge hit and an origin hit.

### Step 6: typecheck the Worker and confirm the app is untouched

```powershell
cd workers/page-edge ; npm run typecheck ; cd ../.. ; npm run ci
```

Expected: the Worker typechecks; `npm run ci` is unchanged (the Worker is outside `src/**` and the app
has not moved yet).

### Step 7: Commit

```
feat(workers): add the page-edge Worker that serves the R2 delivery artifact

A new workers/page-edge package (the media-edge shape) normalizes the request key, reads the
`cache/delivery` artifact from R2, edge-caches it under the normalized key, stamps x-ok-cache and the
surrogate keys (§9), and proxies every non-cacheable lane, non-GET request, and artifact miss to
origin — the fail-open default that makes removing the Worker a no-op for availability (§6.2). The
§7.2 cookie-presence routing is in place; Task 4 relocates the two client islands it replaces. Task 5
adds the nonce injection the entry calls.
```

**Files staged:**
`workers/page-edge/package.json`, `workers/page-edge/tsconfig.json`,
`workers/page-edge/vite.config.ts`, `workers/page-edge/.gitignore`,
`workers/page-edge/cloudflare.config.ts`, `workers/page-edge/src/index.ts`,
`workers/page-edge/src/artifact.ts`, `workers/page-edge/src/routing.ts`

---

## Task 4: Personalization by routing, not rendering (§7.2)

**Owner: code-implementer**

Phase 3 isolated `/`'s landing redirect and `/topics`' members-only category half as client islands.
§7.2 makes both routing decisions at the edge. Task 3 already routes; Task 4 removes the islands and
gives the members-only category index its own Lane D route so the artifact routes stay gate-clean.

### Files

- Create `app/(site)/[locale]/topics/community/page.tsx`
- Modify `app/(site)/[locale]/page.tsx`
- Modify `app/(site)/[locale]/topics/page.tsx`
- Modify `src/modules/platform/domain/lane-manifest.json`
- Delete `src/modules/experience/ui/consumer/landing-redirect.tsx`
- Delete `src/modules/experience/ui/consumer/categories-island.tsx`

### Step 1: the landing redirect leaves the page

`/`'s signed-in redirect is now the Worker's `decide()` (`/` + session cookie → 307 to `/home`).
Remove the `LandingRedirect` island and its `homeHref` prop from
`app/(site)/[locale]/page.tsx`; the page is then a pure Lane B artifact with no hole.

### Step 2: the member category index becomes a Lane D route

`/topics` cannot both be a cached artifact and read the session cookie, and the rendering gate
(`scripts/check-rendering.mjs`) forbids a Lane B route from reading it. So the members-only category
index moves to its own route, `app/(site)/[locale]/topics/community/page.tsx`, which reads the viewer
and renders the category grid — a Lane D route, which the gate exempts. The Worker's `decide()`
already sends a cookie-bearing `/topics` request to it.

`app/(site)/[locale]/topics/page.tsx` drops `CategoriesIsland` and instead renders the sign-in link
that the island showed to guests, pointing at the member route. The read to reuse is
`/api/community/categories` (Phase 3) through the same server-side actor helper the community pages
use; the exact helper is the one referenced by `app/api/community/categories/route.ts`.

**File:** `src/modules/platform/domain/lane-manifest.json` — add `/topics/community` as an explicit
Lane D entry (explicit, even though an unlisted path already defaults to D, so the route's intent is
reviewable).

### Step 3: the archive facet key is already normalized

No app change: `/archive`'s base list stays Lane C, and its cacheability now comes from the
Task-1 normalized key applied at the edge (Task 6's rule) rather than from a page-level facade.
Confirm `/archive` still takes no per-request input.

### Step 4: verify the route table and the gate

```powershell
npm run build ; npm run render:check
```

Expected: `render:check` green (enforcing); `/` and `/topics` remain Lane B with no per-request
input; `/topics/community` is Lane D.

```powershell
npm run test -- tests/unit/platform/route-lane.test.ts tests/unit/platform/lane-manifest.test.ts tests/unit/gateway/locale-rewrite-filter.test.ts
```

All green — the taxonomy is unchanged.

### Step 5: Commit

```
refactor(experience): replace two Lane B islands with edge routing decisions

`/`'s signed-in landing redirect and `/topics`' members-only category half are no longer client
islands: the page-edge Worker routes on session-cookie presence (§7.2), and the members-only category
index gets its own Lane D route (`/topics/community`) rather than a cookie read on a Lane B page, so
the rendering gate stays satisfiable. The archive facet is now cached under the Task-1 normalized key
instead of a page-level facade.
```

**Files staged:**
`app/(site)/[locale]/topics/community/page.tsx`, `app/(site)/[locale]/page.tsx`,
`app/(site)/[locale]/topics/page.tsx`, `src/modules/platform/domain/lane-manifest.json`, plus the two
deleted island files.

---

## Task 5: The edge-injected per-request CSP nonce (§7.3, §13)

**Owner: code-implementer**

Phase 3 recorded the constraint rather than solving it: a cached artifact cannot carry a per-request
nonce, so the theme script was hash-pinned and `CSP_MODE` stayed `report-only`. §7.3 and the spec's
§13 note place the resolution at the edge — the Worker injects the nonce into the artifact it serves.

### Files

- Create `workers/page-edge/src/nonce.ts`
- Modify `src/modules/platform/domain/content-security-policy.ts`

### Step 1: an origins parameter for the shared policy

**File:** `src/modules/platform/domain/content-security-policy.ts`

The Worker cannot read `process.env`; its origins are bindings. Give `buildContentSecurityPolicy` an
optional `origins` parameter defaulting to `resolveCspOrigins()`, so the origin and the Worker emit
the same literal from the same function.

```ts
export function buildContentSecurityPolicy(nonce: string, origins: readonly string[] = resolveCspOrigins()): string {
  const originSuffix = origins.length > 0 ? ` ${origins.join(" ")}` : "";
  // …unchanged body, using `originSuffix`…
}
```

The existing `tests/unit/content-security-policy.test.ts` stays green (the default path is unchanged).

### Step 2: the nonce rewrite

**File:** `workers/page-edge/src/nonce.ts`

`HTMLRewriter` adds a fresh nonce to every `<script>` in the artifact as it streams, and the same
literal is named in the CSP header. The theme script stays hash-pinned (its hash is still in the
policy), so the Phase-3 guarantee is preserved and the `'strict-dynamic'` bootstrap regains a nonce.

```ts
import { buildContentSecurityPolicy, contentSecurityPolicyHeaderName } from "@platform/content-security-policy";

interface NonceEnv {
  CSP_MODE: "off" | "report-only" | "enforce";
  CSP_ORIGINS: string;
}

function freshNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Injects a per-request nonce into the cached artifact (`cacheable-public-surface.md` §7.3, §13).
 * The artifact is shared, so the nonce cannot be baked in at render time; the edge adds it in flight
 * and names it in the CSP, which is the only way a statically-rendered page can carry a
 * `'strict-dynamic'` nonce policy.
 */
export async function injectNonce(response: Response, _request: Request, env: NonceEnv): Promise<Response> {
  if (env.CSP_MODE === "off" || !response.headers.get("Content-Type")?.includes("text/html")) return response;

  const nonce = freshNonce();
  const origins = env.CSP_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
  response.headers.set(contentSecurityPolicyHeaderName(env.CSP_MODE), buildContentSecurityPolicy(nonce, origins));

  if (!response.body) return response;

  return new HTMLRewriter()
    .on("script", { element: (script) => { script.setAttribute("nonce", nonce); } })
    .transform(response);
}
```

### Step 3: confirm the policy and the app's suites

```powershell
npm run test -- tests/unit/content-security-policy.test.ts ; cd workers/page-edge ; npm run typecheck ; cd ../..
```

Expected: the CSP suite green with the default origins; the Worker typechecks with `HTMLRewriter` from
`@cloudflare/workers-types`.

### Step 4: Commit

```
feat(workers): inject the per-request CSP nonce at the edge for cached HTML

The page-edge Worker rewrites the artifact's script tags with a fresh nonce and emits the same
buildContentSecurityPolicy literal the origin uses (now parameterised on origins so the Worker's
bindings, not process.env, supply them). A statically-rendered page can finally carry the
'strict-dynamic' nonce posture the Phase-3 hash pin deferred, with the theme script's hash retained.
```

**Files staged:**
`workers/page-edge/src/nonce.ts`, `src/modules/platform/domain/content-security-policy.ts`

---

## Task 6: Cloudflare cache rules and Tiered Cache (ADR-012 rollout item 3; §8.5, §4.3)

**Owner: infra-operator**

The Edge Worker handles delivery; Cloudflare's own cache still sits in front of it and must be told
what to cache and under which key. ADR-012 rollout item 3 names the four requirements: a normalized
cache key, `s-maxage` plus `stale-while-revalidate`, `Vary` limited to encoding, and a targeted purge
on publish/unpublish — with an explicit confirmation that no private prefix matches a rule. Per the
scoping decision, the rules live in the repo as a document **and** as a runbook procedure.

**Delivered scope (2026-12-11):** the Cloudflare-layer *custom cache key* shown in Step 1 is
Enterprise-only — a Pro/Free zone rejects it with `400` *"not entitled to use the custom cache key
override"*. The normalized key is therefore enforced by the page-edge Worker (`normalizeCacheKey` →
`caches.default`), and the applied zone rules are the host-scoped subset (private-prefix `cache: false`
bypass + parameter-order normalization). See ADR-012's Phase 4 cache-key-scope addendum.

### Files

- Create `infrastructure/cloudflare/cache-rules.json`
- Create `docs/runbooks/edge-cache-rules.md`
- Modify `docs/runbooks/README.md`
- Modify `docs/configuration.md`

### Step 1: the rules as a checked-in document

**File:** `infrastructure/cloudflare/cache-rules.json`

Encode the rule set so it is reviewable in a diff: cache-eligible for the public locale prefixes; the
cache key limited to host/path/allowlisted query; `Vary` limited to `Accept-Encoding`; and a
**negative** match for `/_next`, `/api`, `/auth`, `/account`, `/admin-console`, `/scholar-os`,
`/studio` (the `nonLocalizedPrefixes` in `lane-manifest.json` plus the account prefix) so no private
path is ever cacheable. Tiered Cache is a zone-level switch recorded here as a documented setting.

```jsonc
{
  "tieredCache": "smart",
  "rules": [
    {
      "description": "Cache the public localized surface under the §4.1 normalized key",
      "expression": "(http.request.method eq \"GET\" or http.request.method eq \"HEAD\") and not (starts_with(http.request.uri.path, \"/_next\") or starts_with(http.request.uri.path, \"/api\") or starts_with(http.request.uri.path, \"/auth\") or starts_with(http.request.uri.path, \"/account\") or starts_with(http.request.uri.path, \"/admin-console\") or starts_with(http.request.uri.path, \"/scholar-os\") or starts_with(http.request.uri.path, \"/studio\"))",
      "cacheKey": { "query": { "include": ["tag", "discipline", "cursor", "level"] } },
      "vary": ["Accept-Encoding"]
    }
  ]
}
```

> **As-delivered:** `cacheKey.query.include` is Enterprise-only, so it is **not** set on the live zone
> (the Worker computes the normalized key instead). The live document holds two host-scoped rules: the
> private-prefix `cache: false` bypass and a `cache: true` public rule whose only cache-key setting is
> `ignore_query_strings_order`. See [`cache-rules.json`](../../infrastructure/cloudflare/cache-rules.json).

### Step 2: the runbook procedure

**File:** `docs/runbooks/edge-cache-rules.md`

The operator procedure: apply the rules via the Cloudflare dashboard or the rulesets API; turn on
Tiered Cache (§8.5, the origin shield — *"a cold-cache global event costs one origin fetch rather
than one per PoP"*); verify with `curl -I` that a Lane A route returns a cacheable `Cache-Control`
with `s-maxage`, that a second request is an edge hit, and that a Lane D route (`/account/**`,
`/scholar-os/**`, `/admin-console/**`) returns no cacheable `Cache-Control` and matches no rule; and
record the rollback (delete the ruleset — a reversible CDN change, ADR-012).

### Step 3: index and document the bindings

- `docs/runbooks/README.md` — add `edge-cache-rules.md` to `## Current Files`.
- `docs/configuration.md` — add the Worker's `PAGE_BUCKET`, `CSP_MODE`, `CSP_ORIGINS`,
  `SESSION_COOKIE_NAME`, `HOME_PATH`, `MEMBER_TOPICS_PATH` alongside the existing `MEDIA_CDN_BASE_URL`
  entry.

### Step 4: confirm the docs gate

```powershell
npm run docs:check
```

Exit 0 — the new runbook and the configuration edits resolve.

### Step 5: Commit

```
docs(infra): add the Cloudflare edge cache rules and their runbook

The rules that make Cloudflare key on the §4.1 normalized key, limit Vary to encoding, respect the
per-lane s-maxage/SWR, and never match a private prefix are checked in under
infrastructure/cloudflare/ and applied through a new runbook (with Tiered Cache as the §8.5 origin
shield). ADR-012 rollout item 3.
```

**Files staged:**
`infrastructure/cloudflare/cache-rules.json`, `docs/runbooks/edge-cache-rules.md`,
`docs/runbooks/README.md`, `docs/configuration.md`

---

## Task 7: The finishing documentation and the graduation evidence (ADR-012 rollout item 4)

**Owner: code-implementer + infra-operator**

ADR-012 rollout item 4 names three living docs; §11 names the phase's exit (*"Load test passes;
killing the Worker leaves the site serving"*). Task 7 lands both.

### Files

- Modify `docs/architecture/bangla-localization-slice.md`
- Modify `docs/architecture/server-vs-client-components.md`
- Modify `docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md`
- Create `scripts/load-test-edge.mjs`

### Step 1: record the public/private locale split (O1)

**File:** `docs/architecture/bangla-localization-slice.md` §13.4 O1

O1 asked where the locale choice lives — a cookie/header or a member preference. Phase 1–3 answered it
for the **public** surface (the locale is in the URL; `getLocale()` is retained only for `(staff)`).
O1 is closed there with a pointer to ADR-012, and stays open only for the private `(staff)` surfaces.

### Step 2: the route-placement lane column

**File:** `docs/architecture/server-vs-client-components.md`

The placement checklist gains the lane each placement implies, so a reviewer can see that a Lane A/B
placement may import no request-time primitive (§10) and that a per-visitor value belongs in an
island or behind an edge routing decision (§7.2), not in the shell.

### Step 3: the ADR status

**File:** `docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md`

Mark the rollout items complete: item 3 (edge cache rules) closed by Task 6, item 4 (finishing docs)
closed by this task, with the outcomes recorded. The `## Validation and Success Metrics` list becomes
the evidence pointer for Task 7's load test.

### Step 4: the graduation load test and the fail-open drill

**File:** `scripts/load-test-edge.mjs`

A small, dependency-light load script that records, against QA: edge hit ratio by lane and prefix
(§9 SLIs), TTFB p50/p95, and origin request rate on a cache hit. It compares against
`docs/archive/cache-baseline-2026-12-09.json` (Phase 0) and prints the §9 SLO checks —
*"Lane A and B hit ratio at least 95%"*.

The fail-open drill is the row's second exit criterion: remove the Worker route (or deploy the
pass-through), then `curl -I` a Lane A route and confirm origin still serves it — the site stays up
with the Worker gone.

```powershell
node scripts/load-test-edge.mjs --target https://qa.okkhor.io --duration 60
```

Expected: Lane A/B hit ratio ≥ 95%; the drill's `curl` returns 200 from origin with the Worker route
removed.

### Step 5: the whole gate

```powershell
npm run ci
```

Exit 0 — `lint → typecheck → test:ci → build → render:check (enforcing) → docs:check`. This is the
release gate for the phase and §11's graduation evidence.

### Step 6: Commit

```
docs: close ADR-012's rollout and record the Phase-4 graduation evidence

Record the public/private locale split against §13.4 O1, add the lane column to the route-placement
checklist, mark ADR-012's rollout items 3 and 4 complete, and add the edge load test that produces
the §11 graduation evidence (hit ratio ≥ 95%) together with the fail-open drill — removing the Worker
leaves the site serving.
```

**Files staged:**
`docs/architecture/bangla-localization-slice.md`,
`docs/architecture/server-vs-client-components.md`,
`docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md`,
`scripts/load-test-edge.mjs`

---

## Risks and scope limits carried out of this phase

- **The Worker is a new production surface on the site's own routes.** §12 is explicit: *"Phases 4
  onwards are real operational surface"* and *"should not be adopted without that acknowledgement"*.
  The mitigation is the fail-open default branch — the Worker's most common answer is `fetch(request)`
  — plus the Task-7 drill proving removal is safe.
- **The shared-module import into a second toolchain is the one structural novelty.** Task 3's step 2
  proves it before any logic is written; the fallback is a relative import, never a copy (§6.1's
  divergence warning).
- **Cookie-presence routing can mis-route a stale cookie.** A cookie-bearing request for `/` is sent
  to `/home`, and `/home` is Lane D and re-decides authorization at origin, so a stale cookie costs a
  hop, not a wrong page. This is the §7.2 trade (`ADR-011` keeps the verdict at origin).
- **The per-lane TTLs and the Tier-2 interval are starting positions.** Spec §13: the interval *"is a
  product judgement"*. They are expected to move after the Task-7 measurement, not before.
- **Tiered Cache and the cache rules are zone configuration, not code.** They are checked in and
  runbooked but applied out-of-band; the repo state and the live zone can drift until a future phase
  makes the zone configuration-as-code.
- **The purge path is still Phase 3's.** `revalidateTag` removes the artifact for the keys the Redis
  reverse index holds, which is correct for a single instance and for the surfaces Phase 3 stamped. A
  *lost* purge is not self-healing until the Phase-5 reconciliation sweep; the fail-open and TTLs
  bound the exposure meanwhile (§5.1, §6.2).
- **Phase 5 stays out.** No outbox, no subscriber, no coalescing, no reconciliation, no §10
  purge-contract test. Phase 4 makes Tier-1 correct on the happy path; Phase 5 makes it correct under
  loss.

## Roadmap: Phases 5–6 (not decomposed to task bodies)

Carried here as a sequenced roadmap, for the same reason every earlier phase carried the next: each
is decomposed to full fidelity once the phase before it has a measured after-image.

- **Phase 5** — outbox, invalidation subscriber, request coalescing, reconciliation sweep (§5, §6.2;
  spec §11 row 5), and the §10 purge contract test. This is where a lost purge starts self-healing and
  where the event-to-key map (`§5.2`) is pinned by a test.
- **Phase 6** — media: content addressing, playlist/segment split, public and gated prefixes,
  token-bounded gating, range passthrough (§8; spec §11 row 6). The `media-edge` Worker already
  implements the token-bounded edge read; this phase adds the content-addressed naming and the
  playlist/segment contract.

§12 is the standing caution: the majority of the benefit is Phases 0–3, and Phases 4–6 are additive —
*"the expensive parts are additive, not load-bearing"*. Phase 4 makes the delivery layer real; Phase 5
makes invalidation durable; Phase 6 buys the media contract.
