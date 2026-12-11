# Edge-Surface Full QA Design

## Context

The page-edge Worker (`workers/page-edge`) serves the cacheable public surface for `okkhor.io` from
R2 artifacts under a normalized cache key computed by `normalizeCacheKey` (`caches.default`), falling
open to origin when the artifact or cache operation fails. Prior work delivered: the 1101 diagnostics
and fail-open guarding ([2026-12-11-page-edge-qa-1101-design.md](2026-12-11-page-edge-qa-1101-design.md)),
locale-root normalization, on-demand ISR for `/content/[id]` and `/u/[id]`, and a Phase-4 load test
that passed the Lane A+B hit-ratio SLO (99.8%) against QA.

What no single run has yet proven end-to-end:

- The **fail-open drill** — the second graduation exit of ADR-012 row 4 — was explicitly *not run* in
  the 1101 pass. It remains unproven that removing the Worker, or forcing an artifact failure, leaves
  the site serving.
- Each prior check was run in isolation (a manual `curl`, a one-off load test). There is no
  **repeatable harness** that runs the whole battery and gates on the result, so a lane regression or a
  cache-key regression can ship unnoticed.
- The private/no-store, personalization-routing, and nonce-freshness properties have been spot-checked
  but never asserted together as one pass with evidence retained.

The delivered Cloudflare-layer scope is a host-scoped Pro subset (private-prefix bypass plus
parameter-order normalization); the normalized key itself is Enterprise-only at the Cloudflare layer
and is supplied by the Worker. This QA pass validates the Worker-owned behaviour, which is what
actually serves the surface.

## Goals

- Produce a single, re-runnable QA harness for the edge surface that asserts every lane and delivery
  contract and exits non-zero when a gate fails.
- Retain machine-readable evidence (JSON) plus a human summary for each run.
- Prove the fail-open behaviour by inducing a real failure on QA (both route-removal and an
  artifact/R2 fault) and confirming origin keeps serving 200.
- Confirm the cache-safety boundary: an anonymous cached shell is byte-identical across requests and
  carries no per-visitor values; gated and private surfaces are never publicly cacheable.
- Confirm cache-key normalization (tracking-param stripping, facet allowlist, case/slash/param-order
  canonicalization) produces one key per resource.
- Re-confirm the prior Phase-4 SLO (Lane A+B hit ratio ≥ 95%) inside the same pass.
- Run the full battery against QA, then a read-only spot-check against production; never mutate
  production, and never run the drill or the load test against production.

## Non-Goals

- No change to the Cloudflare-layer cache rules; the Pro subset stands and the Worker remains the
  cache authority for the page surface (ADR-012, Phase 4 cache-key-scope addendum).
- No content caching on Upstash; `REDIS_URL` stays the ISR tag/metadata/reverse-index store.
- No mocked/offline vitest layer in this pass (a possible later increment); this pass is a live
  harness plus the presence of its evidence.
- No production mutations of any kind.

## Design

### 1. Harness and report

A new `scripts/qa-edge.mjs` orchestrates the battery:

```
node scripts/qa-edge.mjs --target https://qa.okkhor.io [--prod-spotcheck https://okkhor.io]
                         [--duration 60] [--concurrency 8] [--out <path>]
```

- Reuses `parseCacheStatus` / `formatCacheStatus` from `src/modules/platform/domain/cache-status.ts`
  so the harness reads the same `x-ok-cache` grammar the edge writes.
- Reuses the route/lane knowledge and the sustained-load + SLO math already in
  `scripts/load-test-edge.mjs` (delegates step 10 to it rather than reimplementing it).
- Writes `docs/archive/edge-qa-<YYYY-MM-DD>.json`: one record per check with `{ name, target, route,
  lane, expected, observed, pass, evidence }`, plus a top-level `gates` and `summary`.
- Prints a human summary (one line per check, then the gate roll-up).
- Exit code `0` only if every gate passed; `1` otherwise.
- An `npm` script `qa:edge` wraps it (`node scripts/qa-edge.mjs`), so the pass is a single command.

### 2. Lane matrix

For one representative route per lane, assert the observed lane and status. The lanes are the observed
values from `src/modules/platform/domain/lane-manifest.json` (A `/scholars` + `/tags` + `/categories`;
B `/`, `/topics`, `/content/*`, `/u/*`; C `/archive`, `/learning`; D everything else):

| Lane | Representative route | Expected |
| --- | --- | --- |
| A | `/en/scholars` | artifact served, `A; HIT` once warm |
| B | `/en`, `/en/topics` | artifact served, `B; HIT` once warm |
| C | `/en/learning` | origin-served transition lane, lane `C` |
| D | `/en/topics/community` | `D; BYPASS`, `Cache-Control: private, no-store` |

The matrix fails the pass if any lane reports a lane value other than its declared lane, or a
cacheable lane never reaches `HIT`. The `media` lane is out of this harness's scope: it is served by a
separate rule (`cache-rules.json`) and has no delivery artifact.

### 3. R2 artifact HIT/MISS

For each artifact-backed route: the first request may `MISS`; a second request must `HIT`. The check
records both statuses so the cold/warm transition is evidence, not assertion.

### 4. Cache-key normalization

- A request carrying a tracking tail (`?utm_source=…&utm_campaign=…&fbclid=…&ref=…&_gl=…`) must reach
  the same cached object as the clean request (both `HIT`, or tracking request `HIT` after the clean
  request warmed the key).
- An allowlisted facet (e.g. `/en/learning?level=beginner`) must be part of the key: the faceted
  request must not share the bare object's `HIT`.
- Parameter order and case/trailing-slash variants must resolve to one key (one `HIT`).

### 5. Personalization routing and the cache-safety boundary

- Two anonymous GETs of a Lane B route must return byte-identical HTML **once the per-request CSP
  nonce is masked** (the §10 cache-safety test): no per-visitor value may reach the cached shell. The
  nonce is injected per request (§7), so it is the one field that legitimately differs between two
  otherwise-identical responses.
- A request with a session cookie must take the dynamic branch, not serve the anonymous artifact.
- The check asserts the anonymous shell HTML does not contain viewer-specific markers while remaining
  `HIT`.

### 6. Private / no-store and the leak assertion

- Lane D routes and the account/security surfaces must return `Cache-Control: private, no-store`.
- No response that carries `Set-Cookie` may also carry a public cacheable `Cache-Control` (the §10
  leak assertion). A single violation fails the pass.

### 7. Nonce freshness

- N sequential GETs of a Lane B route must produce N distinct `nonce=` values in the HTML. A repeated
  nonce means the front Cloudflare cache served the page and the Worker did not run — a fail.
- The CSP header's `nonce-…` must match the HTML nonce for the same response.
- With `CSP_MODE=off` (QA toggle) the nonce is absent; the check tolerates that mode but records it.

### 8. Locale-root and on-demand ISR detail

- `/en` and `/bn` must serve the root artifact (`cache/delivery/en` / `…/bn`) as `HIT`, not origin —
  the registry of the 1101 locale-root fix.
- `/en/content/demo` and `/en/u/demo` must go MISS (first) → HIT (warm); the on-demand ISR paths.

### 9. Fail-open drill (QA only)

Two induced failures, both followed by a restore, both asserting origin keeps serving:

- **9a — route removal.** Detach the page-edge Worker's route for `qa.okkhor.io` through the
  Cloudflare API (`cf`/Wrangler, zone `CLOUDFLARE_ZONE_ID`), `GET /en/scholars` and assert a 200 origin
  response with no `x-ok-cache` header (the Worker is gone), then reattach the route and assert
  `x-ok-cache` returns. The restore is verified before the check is recorded as passed.
- **9b — artifact/R2 fault.** With a QA-only fault flag set on the Worker (environment variable, QA
  mode only; never production), force the artifact fetch to fail so the `() => fetch(request)`
  fallback runs; assert a 200 response proxied from origin and no stale artifact served. Unset the
  flag and assert normal artifact serving resumes.

Both are recorded with the observed status and the restore confirmation. The drill must **not** run
against production; if `--prod-spotcheck` is set, step 9 is skipped and the skip is recorded.

### 10. Load test and SLO gate

Delegates to `scripts/load-test-edge.mjs` (default 60s, concurrency 8) against the QA target and folds
its result in: `slo.laneABHitRatio ≥ 0.95` is a harness gate. The load report path is captured as
evidence. The load test never runs against production.

### 11. Production read-only spot-check

When `--prod-spotcheck` is passed, re-run the §2 lane matrix and a single §7 nonce-freshness check
against the production origin, reads only. Any production mutation is out of scope; a failure here is
reported as a gate failure but triggers no automated remediation.

## Guardrails

- The harness is read-only against both targets except for the §9 drill, which is confined to QA and
  always restores state within the same run.
- No secrets, cookies, query strings, request headers, or id-bearing path segments are written to the
  report; the report records routes and header values only.
- The drill's route detach/reattach is idempotent and verified; a failed restore is itself a gate
  failure so a half-applied drill cannot leave QA with the Worker detached.

## Delivery criteria

- `npm run qa:edge -- --target https://qa.okkhor.io --prod-spotcheck https://okkhor.io` exits `0`.
- `docs/archive/edge-qa-<date>.json` exists and every gate is `pass`.
- The fail-open drill (9a and 9b) is recorded as run, with restore confirmed.
- The Phase-4 SLO (Lane A+B ≥ 95%) is recorded as pass.
- This is the ADR-012 row-4 graduation evidence.

## References

- [ADR-012](../../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md) — row 4 graduation
- [cacheable-public-surface.md](../../architecture/cacheable-public-surface.md) — §6 lanes, §9 SLOs, §10
  guardrails, §11 row 4
- [2026-12-11-page-edge-qa-1101-design.md](2026-12-11-page-edge-qa-1101-design.md) — prior diagnostics;
  notes the drill was not run
- [edge-cache-rules.md](../../runbooks/edge-cache-rules.md) — the operator verify signals
- `scripts/load-test-edge.mjs`, `scripts/capture-cache-baseline.mjs` — prior harnesses to reuse
- `src/modules/platform/domain/cache-status.ts` — the `x-ok-cache` grammar
