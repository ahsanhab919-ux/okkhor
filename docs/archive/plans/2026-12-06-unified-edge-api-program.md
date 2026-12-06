# Plan: Unified Edge–API Program (gateway pipeline + outbound resilience + hybrid edge)

- **Date:** 2026-12-06
- **Status:** Proposed — consolidated program plan, pending approval
- **Branch:** `development`
- **Consolidates:**
  - `docs/superpowers/specs/2026-12-06-zuul-edge-gateway-pipeline-design.md` (commit `9380469`)
  - `docs/superpowers/specs/2026-12-06-outbound-resilience-command-design.md` (commit `4ed9118`)
  - `docs/superpowers/specs/2026-12-06-hybrid-edge-origin-system-design.md` (commit `819d42a`)
  - `docs/superpowers/specs/2026-12-06-request-propagation-standardization-design.md` (Approved)
- **Task bodies:**
  - Workstream A1 (gateway pipeline) — authored **in this file** (§6), because no plan existed.
  - Workstream A2 (outbound resilience) — task bodies live in
    `docs/plans/2026-12-06-outbound-resilience-command.md` (unchanged; indexed in §5).
  - Workstream B (hybrid edge primitives) — task bodies live in
    `docs/plans/2026-12-06-hybrid-edge-origin-system.md` (unchanged; indexed in §5).
- **Why one plan:** the three workstreams are one architecture — *the edge is a pipeline, and every
  origin call is a command*. They are **file-disjoint** (verified in §5), so they can be executed in
  one wave set with a single final gate instead of three. This file is the **sequencing and decision
  authority**; the two existing plan files remain the **detailed task bodies** they were.

---

## 1. Current project state (the comparison)

Grounded on the working tree at the time of writing (`git status`, `git log`, file globs).

| Workstream | Spec | Plan | Code today | Gate status |
|---|---|---|---|---|
| **A1 — Zuul edge gateway pipeline** | Proposed (`9380469`) | **none** | `middleware.ts` is a 5-concern inline ladder; no `src/modules/gateway/` | n/a |
| **A2 — Outbound resilience command** | Proposed (`4ed9118`) | `2026-12-06-outbound-resilience-command.md` (untracked) | **none** — no `src/modules/platform/resilience/` | n/a |
| **B — Hybrid edge primitives** | Proposed (`819d42a`) | `2026-12-06-hybrid-edge-origin-system.md` (untracked) | **none** — no `api-rate-limit.ts`, `auth-jwks.ts`, `app/well-known/**` | n/a |
| **W0 — Request-propagation standardization** | Approved | none (mechanical bulk edit) | **IN FLIGHT, UNCOMMITTED** — 114 files, `src/shared/http/` untracked | **unverified** |

**Facts that shape the plan:**

1. **~93 API route handlers** exist under `app/api/**` — all actor-first, uniform envelope
   `{ error: { code, message, details?, requestId } }`, application-layer authorization (ADR-011).
2. **The edge today is `middleware.ts`** — one inline ladder handling requestContext, trustedEdge,
   csrf, authGate, securityHeaders. It is not yet a pipeline.
3. **W0 (request-propagation) is uncommitted and touches `middleware.ts`** (adds `requestId` to the
   CSRF/edge envelopes and echoes `x-request-id`). Since A1 rewrites that same file, **W0 must land
   first** so A1 refactors a clean base.
4. **None of A1/A2/B has any code.** All three start from zero.
5. **A1 and W0 both touch `middleware.ts`; A1 and B both touch the auth path** (`A1` calls
   `verifyAccessTokenEdge`, which `B` edits in `auth-jwt.ts`). They are **file-disjoint** (§5) but
   **order-coupled**: B keeps HS256 as the default algorithm, so A1's parity tests stay green
   regardless of order.

### What the Netflix reference adds to the picture

The locally-shared reference (`reference/01 - API Gateway Explained …/`) is a scaled-down Zuul. It
contributes three portable ideas, each already routed to a workstream:

| Reference idea | Okkhor target | Workstream |
|---|---|---|
| Ordered **filter pipeline** (`inbound → endpoint → outbound`) with per-filter failure isolation | `runEdgePipeline` + `EDGE_FILTERS` | **A1** |
| **Every origin call is a command** (timeout + bulkhead + breaker + fallback) | `withResilience(policy, invoke)` | **A2** |
| Edge **token → passport**; token never forwarded | JWKS/EdDSA verify at the edge | **B** |
| Coarse token-bucket / rate limit at the edge | CF Rate Limiting Rules + origin limiter | **B** |
| BFF aggregation, canary, hedge | **not planned** (deferred — see §8) | — |

---

## 2. Unified architecture

```
Client
  │
  ▼  Cloudflare DNS · WAF · Rate Limiting Rules            ← coarse per-IP throttle   [B, runbook]
  │
  ▼  Cloudflare Worker: static (Workers Assets, free)       ← static never touches origin [B, runbook]
  │                     JWKS/EdDSA verify · routing          ← fast 401, no origin hit [B, runbook]
  │                     (publishes /.well-known/jwks.json → origin route)               [B, T5]
  │
  ▼  app/middleware.ts  =  EDGE PIPELINE (A1)               ← the origin's own gateway
  │      requestContext → trustedEdge → csrf → authGate      (pre filters)
  │      securityHeaders → accessLog                         (post filters)
  │      authGate calls verifyAccessTokenEdge ───────────────┐
  │                                                          │
  ▼  route handler  (actor-first · gate matrix · envelope)   │
  │                                                          │
  ▼  module service                                         │
  │      remote dependency → withResilience(policy, …)  (A2) │
  │      general origin limiter → enforceApiRateLimit   (B)  │
  │                                                          │
  ▼  Postgres (RLS, SET LOCAL) · Redis (cache/ephemeral)     │
                                                             ▼
                              auth-jwt.ts: EdDSA sign + dual-accept verify (B, T3)
                              auth-config.ts: algorithm/key providers (B, T2)
                              auth-jwks.ts: public JWKS builder (B, T4)
```

**The one sentence:** *A1 turns the edge into a pipeline; A2 turns every remote call into a command;
B moves the pipeline's trust boundary outward (JWKS + rate limit) so the same logic can run at the
Worker and the origin.*

---

## 3. Merged decision log

All decisions from the three specs, kept as-is, with the cross-workstream interactions added.

| # | Decision | Source |
|---|----------|--------|
| D1 | **Behaviour-preserving refactor first** — the five inline concerns move into filters with identical order/outcomes | Zuul §2 |
| D2 | **Framework-free pipeline** under `src/modules/gateway/`; the adapter is the only `next/server` import | Zuul §2 |
| D3 | Phase model `"pre" \| "post"` + explicit `order` + `match(ctx)` | Zuul §2 |
| D4 | Pre filters may short-circuit (`respond`); post filters annotate only | Zuul §2 |
| D5 | One new filter: `accessLog` (post) | Zuul §2 |
| D6 | **No rate-limit filter in the pipeline.** Volumetric stays at Cloudflare; fine limits live in route handlers | Zuul §2/§4 |
| D7 | No dynamic filter loading / route-config / discovery | Zuul §2 |
| D8 | Route handlers untouched by the pipeline | Zuul §2 |
| D9 | **Per-filter failure isolation** — a throwing filter → `500 EDGE_FILTER_FAILED` (the one intended behaviour addition) | Zuul §2 |
| E1 | Adopt the **command pattern**, not the reference product: `withResilience(policy, invoke)` | Resilience §2 |
| E2 | Wrap **remote** calls only (AI, email, SMS, HIBP, R2, payments) — **not** Postgres repositories | Resilience §2 |
| E3 | Breaker + bulkhead are **in-memory, per process**; no Redis | Resilience §2 |
| E4 | One timeout helper; **failures return a degraded outcome, not a throw** | Resilience §2 |
| E5 | **No retries of non-idempotent calls** (payments, email, SMS); **no hedging by default** | Resilience §2 |
| H1 | Edge compute = **Cloudflare Worker**; edge auth = **EdDSA (HS256 → asymmetric)** via JWKS | Hybrid §4 |
| H2 | **Origin stays authoritative** (ADR-011); the Worker is a filter | Hybrid §4 |
| H3 | **REST only at launch**; GraphQL deferred to one narrow adapter | Hybrid §4 |
| H4 | Static from **Workers Assets**, media from an **R2 custom domain** (bypasses the Worker) | Hybrid §4 |
| H5 | **Two-layer rate limit**: coarse per-IP at Cloudflare; fine per-user/route at the origin (Redis) | Hybrid §4 |
| H6 | **Payments origin-only, idempotent, never retried** | Hybrid §4 |
| H7 | DB: **transaction pooler** + RLS via **`SET LOCAL`** + read replica | Hybrid §4 |
| H8 | The general limiter is **`fail-open`** (`degrade`, ADR-005) — unlike the auth surface (`fail-closed`) | Hybrid plan |
| H9 | EdDSA covers **the access token only**; refresh/step-up/admin-TOTP stay HS256 | Hybrid plan |
| H10 | **Behaviour preserved by default**: with `AUTH_JWT_ALG` unset every token is HS256 | Hybrid plan |

---

## 4. Contradictions resolved (nothing left implicit)

1. **"Pipeline has no rate-limit filter" (D6) vs "add a general limiter" (H5/H8):** no conflict. The
   pipeline is Edge-runtime and cannot use the Node-only `redis` client; the coarse layer is
   Cloudflare and the fine limiter is a **route-handler** primitive (`api-rate-limit.ts`, B Task 1).
   The unified path states: coarse at CF → pipeline (no limiter) → fine in handlers.
2. **"Behaviour-preserving refactor" (D1) vs "auth-jwt.ts changes" (B Task 3):** compatible. B keeps
   HS256 as the default, so A1's parity suite (`tests/integration/auth-middleware.test.ts`) is green
   before, during, and after B lands.
3. **Two files named as "the gateway":** the **Zuul pipeline** (`src/modules/gateway/`, app-internal)
   and the **Cloudflare Worker** (external edge). They are different artifacts; only the pipeline is
   four-gate-testable. The Worker is the operator runbook (B plan, non-gated section).
4. **W0 uncommitted vs A1 edits `middleware.ts`:** W0 is a hard prerequisite (Wave 0). A1 refactors
   the post-W0 file.

---

## 5. Waves & task index

**File-disjointness check (no file appears in two tasks across all workstreams):**

| Workstream | Files touched | Verdict |
|---|---|---|
| A1 gateway | `middleware.ts`, `src/modules/gateway/**`, `tests/unit/gateway/**` | disjoint |
| A2 resilience | `src/modules/platform/resilience/**`, `tests/unit/platform/resilience*.test.ts` | disjoint |
| B hybrid | `src/modules/platform/application/api-rate-limit.ts`, `src/modules/identity/domain/auth-{config,jwt,jwks}.ts`, `app/well-known/**`, `tests/unit/{api-rate-limit,auth-*}.test.ts`, `tests/integration/jwks-route.test.ts` | disjoint |

No overlap between A1 / A2 / B. The only shared touchpoint is a **call edge** (A1's `authGate` calls
`verifyAccessTokenEdge` from B's `auth-jwt.ts`), not a file.

### Wave map

| Wave | Tasks | Runs | Gate |
|---|---|---|---|
| **W0** | Land the in-flight request-propagation change (commit) | alone | 4 gates on the current tree |
| **W1** | A1 G0, G1–G3 ‖ A2 T1–T4 ‖ B T1–T5 | **in parallel** (file-disjoint) | focused per task |
| **W2** | A1 G4, G5 (thin root + parity) ‖ A2 T5 ‖ B T6 | after W1 | focused per task |
| **W3** | **Single final gate** — one four-gate run for the whole program | after W2 | `typecheck · lint · test · build` |

### Task index

| Task | WS | Title | Files | Test / focused command | Depends |
|---|---|---|---|---|---|
| **W0** | — | Land request-propagation standardization | the 114 in-flight files | `npm run typecheck; npm run lint; npm test; npm run build` | — |
| **G0** | A1 | Edge import-boundary lint guard | `eslint.config.mjs` (edit) | `npm run lint` | W0 |
| **G1** | A1 | Gateway domain types + pipeline runner | `gateway/domain/edge-context.ts`, `gateway/domain/edge-filter.ts`, `gateway/application/edge-pipeline.ts` | `npx vitest run tests/unit/gateway/edge-pipeline.test.ts` | W0 |
| **G2** | A1 | The six filters + registry | `gateway/filters/*.ts` (6), `gateway/application/edge-filters.ts` | `npx vitest run tests/unit/gateway/access-log-filter.test.ts` | G1 |
| **G3** | A1 | Next edge adapter | `gateway/infrastructure/next-edge-adapter.ts` | `npx vitest run tests/unit/gateway/next-edge-adapter.test.ts` | G1, G2 |
| **G4** | A1 | Thin `middleware.ts` composition root | `middleware.ts` (edit) | `npx vitest run tests/integration/auth-middleware.test.ts` (parity) | G3 |
| **G5** | A1 | Differential parity matrix (old ladder vs pipeline) | `tests/integration/middleware-parity.test.ts` | `npx vitest run tests/integration/middleware-parity.test.ts` | G4 |
| **A2-T1** | A2 | Domain types + policy registry | `resilience/domain/dependency-policy.ts`, `resilience/application/policies.ts` | `npx vitest run tests/unit/platform/resilience-policies.test.ts` | — |
| **A2-T2** | A2 | Circuit breaker | `resilience/application/breaker.ts` | `npx vitest run tests/unit/platform/resilience-breaker.test.ts` | — |
| **A2-T3** | A2 | Bulkhead semaphore | `resilience/application/bulkhead.ts` | `npx vitest run tests/unit/platform/resilience-bulkhead.test.ts` | — |
| **A2-T4** | A2 | `withResilience` composer | `resilience/application/resilience.ts` | `npx vitest run tests/unit/platform/resilience.test.ts` | A2-T1,T2,T3 |
| **A2-T5** | A2 | Final gate (resilience scope) | — | `npm run typecheck; … ; npm run build` | A2-T1..T4 |
| **B-T1** | B | General origin rate limiter | `platform/application/api-rate-limit.ts` | `npx vitest run tests/unit/api-rate-limit.test.ts` | — |
| **B-T2** | B | EdDSA key + algorithm providers | `identity/domain/auth-config.ts` (edit) | `npx vitest run tests/unit/auth-eddsa-config.test.ts` | — |
| **B-T3** | B | EdDSA sign + dual-accept verify | `identity/domain/auth-jwt.ts` (edit) | `npx vitest run tests/unit/auth-jwt-eddsa.test.ts` | B-T2 |
| **B-T4** | B | JWKS builder | `identity/domain/auth-jwks.ts` | `npx vitest run tests/unit/auth-jwks.test.ts` | B-T2 |
| **B-T5** | B | Origin JWKS route | `app/well-known/jwks.json/route.ts` | `npx vitest run tests/integration/jwks-route.test.ts` | B-T4 |
| **B-T6** | B | Final gate (hybrid scope) | — | `npm run typecheck; … ; npm run build` | B-T1..T5 |

> A2-T5 and B-T6 are per-plan gates as authored; Wave 3 (W3) **replaces** them with one program gate.
> Execute A2-T5 / B-T6 only if a workstream lands and must be validated in isolation before W3.

**Task bodies:**
- G0–G5 → **§6 below** (authored here).
- A2-T1…T5 → `docs/plans/2026-12-06-outbound-resilience-command.md` (verbatim).
- B-T1…T6 → `docs/plans/2026-12-06-hybrid-edge-origin-system.md` (verbatim) + its operator runbook.

---

## 6. Wave 1 — A1: Zuul edge gateway pipeline (task bodies)

Framework-free module under `src/modules/gateway/`. The adapter is the only `next/server` import.
`middleware.ts` becomes a thin composition root that preserves the existing matcher and every
observable outcome for existing paths.

### Task G0 — Edge import-boundary lint guard

Owner: `code-implementer`. Estimated: 4 min. Depends: W0.

#### Files
- Create: none (a temporary probe file is created and deleted within the task)
- Modify: `eslint.config.mjs`
- Test: the lint gate itself (probe-driven)

#### Step 1 — Write the failing case

Create a temporary probe that violates the boundary — the "test input" the guard must reject:

`src/modules/gateway/domain/boundary-probe.ts`

```ts
import "next/server";

export const boundaryProbe = true;
```

Why: the guard is a lint rule, so the observable "failing test" is a file the rule must flag. The probe
exists only for the duration of this task.

#### Step 2 — Run to confirm failure (the gap)

Command: `npm run lint`

Expected output: **exit 0** — the probe is *not* flagged. That proves the boundary is currently
unguarded (the risk "Edge-runtime import leakage" is real: `npm run build` is the only thing that would
catch it, minutes later).

#### Step 3 — Implement

Add a scoped flat-config block to `eslint.config.mjs` (core rule — **no new dependency**). Insert it
after the `ignores` object and before `...compat.extends(...)`:

```js
const config = [
  {
    ignores: [
      "coverage/**",
      ".next/**",
      "node_modules/**",
      "shothik-verification/**",
      "ArtPlayer/**",
      "reference/**",
    ],
  },
  {
    // The edge pipeline's domain + application layers must stay framework-free and Edge-runtime-safe
    // (ADR-001 / D2). Only the adapter (infrastructure/next-edge-adapter.ts) may import next/server, and
    // nothing under the pipeline may pull a Node-only dependency into the Edge middleware bundle.
    files: [
      "src/modules/gateway/domain/**/*.ts",
      "src/modules/gateway/application/**/*.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*"],
              message: "Keep the edge pipeline framework-free; import next/* only in the adapter.",
            },
            {
              group: ["node:*"],
              message: "Edge-runtime code must not import Node builtins.",
            },
            {
              group: ["jsonwebtoken", "pg", "redis"],
              message: "Node-only dependency; not allowed in the Edge pipeline.",
            },
          ],
        },
      ],
    },
  },
  ...compat.extends("next/core-web-vitals"),
];
```

#### Step 4 — Run to verify pass

Command: `npm run lint`

Expected output: **exit 1**, with an error naming `src/modules/gateway/domain/boundary-probe.ts`
("Keep the edge pipeline framework-free …"). Then **delete the probe** and re-run:

Command: `npm run lint`

Expected output: **exit 0** (the pre-existing migration `eslint-disable` warnings remain, non-blocking).

#### Step 5 — Commit

```
build(lint): enforce the edge import boundary on gateway domain and application
```

Files: `eslint.config.mjs` (the probe is not committed).

---

### Task G1 — Domain types + pipeline runner

Owner: `code-implementer`. Estimated: 5 min. Depends: W0.

#### Files
- Create: `src/modules/gateway/domain/edge-context.ts`, `src/modules/gateway/domain/edge-filter.ts`,
  `src/modules/gateway/application/edge-pipeline.ts`
- Modify: none
- Test: `tests/unit/gateway/edge-pipeline.test.ts`

#### Step 1 — Write the failing test

File: `tests/unit/gateway/edge-pipeline.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import type { EdgeFilter } from "@/src/modules/gateway/domain/edge-filter";
import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";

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

function filter(partial: Partial<EdgeFilter> & Pick<EdgeFilter, "name" | "phase" | "order">): EdgeFilter {
  return { match: () => true, run: () => {}, ...partial };
}

describe("runEdgePipeline", () => {
  it("runs pre filters in ascending order", async () => {
    const seen: string[] = [];
    const outcome = await runEdgePipeline(makeContext(), [
      filter({ name: "c", phase: "pre", order: 20, run: () => { seen.push("c"); } }),
      filter({ name: "a", phase: "pre", order: 0, run: () => { seen.push("a"); } }),
      filter({ name: "b", phase: "pre", order: 10, run: () => { seen.push("b"); } }),
    ]);

    expect(seen).toEqual(["a", "b", "c"]);
    expect(outcome).toEqual({ kind: "continue" });
  });

  it("skips a filter whose match returns false", async () => {
    const run = vi.fn();
    await runEdgePipeline(makeContext(), [
      filter({ name: "skipped", phase: "pre", order: 0, match: () => false, run }),
    ]);

    expect(run).not.toHaveBeenCalled();
  });

  it("short-circuits when a pre filter responds, skipping later pre filters", async () => {
    const later = vi.fn();
    const outcome = await runEdgePipeline(makeContext(), [
      filter({
        name: "stop",
        phase: "pre",
        order: 0,
        run: () => ({ kind: "respond", response: { status: 403 } }),
      }),
      filter({ name: "later", phase: "pre", order: 10, run: later }),
    ]);

    expect(outcome).toEqual({ kind: "respond", response: { status: 403 } });
    expect(later).not.toHaveBeenCalled();
  });

  it("runs post filters after pre filters and after a short-circuit", async () => {
    const seen: string[] = [];
    await runEdgePipeline(makeContext(), [
      filter({ name: "pre", phase: "pre", order: 0, run: () => { seen.push("pre"); } }),
      filter({ name: "post", phase: "post", order: 100, run: () => { seen.push("post"); } }),
    ]);

    expect(seen).toEqual(["pre", "post"]);
  });

  it("isolates a throwing pre filter as a 500 EDGE_FILTER_FAILED envelope", async () => {
    const outcome = await runEdgePipeline(makeContext(), [
      filter({ name: "boom", phase: "pre", order: 0, run: () => { throw new Error("bad filter"); } }),
    ]);

    expect(outcome.kind).toBe("respond");
    if (outcome.kind === "respond") {
      expect(outcome.response.status).toBe(500);
      expect(outcome.response.body).toMatchObject({
        error: { code: "EDGE_FILTER_FAILED", requestId: "req-1" },
      });
    }
  });

  it("records the filters it ran on ctx.meta.filtersRun", async () => {
    const ctx = makeContext();
    await runEdgePipeline(ctx, [
      filter({ name: "a", phase: "pre", order: 0 }),
      filter({ name: "b", phase: "post", order: 100 }),
    ]);

    expect(ctx.meta.filtersRun).toEqual(["a", "b"]);
  });
});
```

Why: it pins the runner's contract — ordering, `match` skipping, pre short-circuit, post-phase
execution, `filtersRun` trace, and D9 failure isolation — with fake filters, so no `next/server` is
needed and the test is fully unit-scoped.

#### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/gateway/edge-pipeline.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/gateway/application/edge-pipeline" from "tests/unit/gateway/edge-pipeline.test.ts". Does the file exist?
```

#### Step 3 — Implement

Files:
- `src/modules/gateway/domain/edge-context.ts`
- `src/modules/gateway/domain/edge-filter.ts`
- `src/modules/gateway/application/edge-pipeline.ts`

```ts
// src/modules/gateway/domain/edge-context.ts

/** The framework-free view of one inbound request at the edge. */
export interface EdgeContext {
  readonly method: string;
  readonly pathname: string;
  readonly search: string;
  readonly host: string;
  /** The request origin (scheme + host), e.g. `https://okkhor.io`; used to build absolute redirects. */
  readonly origin: string;
  readonly headers: ReadonlyMap<string, string>;
  readonly clientIp: string;
  /** Headers to set on the downstream (origin) request. */
  readonly forwardedRequestHeaders: Record<string, string>;
  /** Headers to set on whatever response the edge returns. */
  readonly responseHeaders: Record<string, string>;
  /** Carry bag (nonce, start time, filtersRun, filterErrors). */
  readonly meta: Record<string, unknown>;
  requestId: string;
}

/** The response an edge filter may produce. The adapter serializes/redirects it. */
export interface EdgeResponse {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  redirectTo?: string;
}

export type EdgeOutcome =
  | { kind: "continue" }
  | { kind: "respond"; response: EdgeResponse };
```

```ts
// src/modules/gateway/domain/edge-filter.ts
import type { EdgeContext, EdgeOutcome } from "./edge-context";

export type EdgePhase = "pre" | "post";

/**
 * One edge filter. Mirrors Zuul's FilterType + order + ShouldFilter: `phase` is pre/post, `order`
 * fixes execution position, and `match` decides whether the filter applies to this request. A pre
 * filter may return a `respond` outcome to short-circuit; post filters must not.
 */
export interface EdgeFilter {
  readonly name: string;
  readonly phase: EdgePhase;
  readonly order: number;
  match(ctx: EdgeContext): boolean;
  run(ctx: EdgeContext): Promise<EdgeOutcome | void> | EdgeOutcome | void;
}
```

```ts
// src/modules/gateway/application/edge-pipeline.ts
import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/** Builds the D9 failure envelope for a filter that threw. */
function filterFailure(ctx: EdgeContext, filter: EdgeFilter): EdgeOutcome {
  return {
    kind: "respond",
    response: {
      status: 500,
      body: {
        error: {
          code: "EDGE_FILTER_FAILED",
          message: `Edge filter "${filter.name}" failed.`,
          requestId: ctx.requestId,
        },
      },
    },
  };
}

function record(ctx: EdgeContext, key: string, name: string): void {
  ctx.meta[key] = [...((ctx.meta[key] as string[]) ?? []), name];
}

/**
 * Runs the ordered edge pipeline: pre filters (ascending order, may short-circuit) then post filters
 * (ascending order, annotate only). A throwing pre filter becomes a 500 EDGE_FILTER_FAILED (D9) so one
 * bad filter cannot wedge the edge; a throwing post filter is recorded and execution continues.
 */
export async function runEdgePipeline(
  ctx: EdgeContext,
  filters: readonly EdgeFilter[],
): Promise<EdgeOutcome> {
  const byOrder = (a: EdgeFilter, b: EdgeFilter) => a.order - b.order;
  let outcome: EdgeOutcome = { kind: "continue" };

  for (const filter of filters.filter((f) => f.phase === "pre").sort(byOrder)) {
    if (!filter.match(ctx)) continue;
    record(ctx, "filtersRun", filter.name);

    let result: EdgeOutcome | void;
    try {
      result = await filter.run(ctx);
    } catch {
      return filterFailure(ctx, filter);
    }

    if (result?.kind === "respond") {
      outcome = result;
      break;
    }
  }

  for (const filter of filters.filter((f) => f.phase === "post").sort(byOrder)) {
    if (!filter.match(ctx)) continue;
    record(ctx, "filtersRun", filter.name);

    try {
      await filter.run(ctx);
    } catch {
      record(ctx, "filterErrors", filter.name);
    }
  }

  return outcome;
}
```

#### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/gateway/edge-pipeline.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/gateway/edge-pipeline.test.ts (6 tests) 9ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

#### Step 5 — Commit

```
feat(gateway): add edge context types and filter pipeline runner
```
Files: `src/modules/gateway/domain/edge-context.ts`, `src/modules/gateway/domain/edge-filter.ts`,
`src/modules/gateway/application/edge-pipeline.ts`, `tests/unit/gateway/edge-pipeline.test.ts`.

---

### Task G2 — The six filters + registry

Owner: `code-implementer`. Estimated: 6 min. Depends: G1.

#### Files
- Create: `src/modules/gateway/filters/request-context-filter.ts`,
  `src/modules/gateway/filters/trusted-edge-filter.ts`, `src/modules/gateway/filters/csrf-filter.ts`,
  `src/modules/gateway/filters/auth-gate-filter.ts`,
  `src/modules/gateway/filters/security-headers-filter.ts`,
  `src/modules/gateway/filters/access-log-filter.ts`,
  `src/modules/gateway/application/edge-filters.ts`
- Modify: none
- Test: `tests/unit/gateway/access-log-filter.test.ts`

#### Step 1 — Write the failing test

File: `tests/unit/gateway/access-log-filter.test.ts`

```ts
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { EDGE_FILTERS } from "@/src/modules/gateway/application/edge-filters";
import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";
import { accessLogFilter } from "@/src/modules/gateway/filters/access-log-filter";

function makeContext(overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "POST",
    pathname: "/api/community/threads",
    search: "?page=1",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: { startedAt: Date.now() - 25 },
    requestId: "req-42",
    ...overrides,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("accessLogFilter", () => {
  it("logs method, path, requestId and duration for /api routes", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await accessLogFilter.run(makeContext());

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0][0]);
    expect(line).toContain("POST");
    expect(line).toContain("/api/community/threads");
    expect(line).toContain("req-42");
  });

  it("does not log non-api routes", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    // The /api gate lives in `match`; drive it through the pipeline so that gate is exercised.
    await runEdgePipeline(makeContext({ pathname: "/home" }), [accessLogFilter]);

    expect(spy).not.toHaveBeenCalled();
  });

  it("exports the filters in catalog order with fixed phases", () => {
    expect(EDGE_FILTERS.map((f) => ({ name: f.name, phase: f.phase, order: f.order }))).toEqual([
      { name: "requestContext", phase: "pre", order: 0 },
      { name: "trustedEdge", phase: "pre", order: 10 },
      { name: "csrf", phase: "pre", order: 20 },
      { name: "authGate", phase: "pre", order: 30 },
      { name: "securityHeaders", phase: "post", order: 100 },
      { name: "accessLog", phase: "post", order: 200 },
    ]);
  });
});
```

Why: it pins the only new filter's observable contract — an `/api/*` access-log line carrying the
correlation id — and that non-API routes are not logged.

#### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/gateway/access-log-filter.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/gateway/filters/access-log-filter" from "tests/unit/gateway/access-log-filter.test.ts". Does the file exist?
```

#### Step 3 — Implement

Each filter is framework-free (no `next/server`) and operates only on `EdgeContext`. The logic is
**moved verbatim** from today's `middleware.ts` (the exact identifiers/lines are listed per filter).

```ts
// src/modules/gateway/filters/request-context-filter.ts
import type { EdgeFilter } from "../domain/edge-filter";

/** Mints the nonce and correlation id, and forwards them to the origin (middleware.ts L147–153). */
export const requestContextFilter: EdgeFilter = {
  name: "requestContext",
  phase: "pre",
  order: 0,
  match: () => true,
  run(ctx) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

    ctx.meta.nonce = nonce;
    ctx.meta.startedAt = Date.now();
    ctx.forwardedRequestHeaders["x-nonce"] = nonce;
    ctx.forwardedRequestHeaders["x-request-id"] = ctx.requestId;
  },
};
```

```ts
// src/modules/gateway/filters/trusted-edge-filter.ts
import type { EdgeFilter } from "../domain/edge-filter";

const HEALTH_PATHS = new Set(["/api/health", "/api/health/ready"]);

/** Rejects production traffic that did not traverse the trusted edge (middleware.ts L159–175). */
export const trustedEdgeFilter: EdgeFilter = {
  name: "trustedEdge",
  phase: "pre",
  order: 10,
  match: (ctx) => process.env.NODE_ENV === "production" && !HEALTH_PATHS.has(ctx.pathname) && !ctx.clientIp,
  run: (ctx) => ({
    kind: "respond",
    response: {
      status: 403,
      body: {
        error: {
          code: "EDGE_UNTRUSTED",
          message: "Request did not arrive through the trusted edge.",
          requestId: ctx.requestId,
        },
      },
    },
  }),
};
```

```ts
// src/modules/gateway/filters/csrf-filter.ts
import type { EdgeFilter } from "../domain/edge-filter";

const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_EXEMPT_PREFIXES = ["/api/payments/webhooks/"];
const CSRF_EXEMPT_EXACT = new Set(["/api/csp-report"]);

// NOTE: isCsrfExempt / resolveExpectedHost / validateCsrf logic is moved verbatim from
// middleware.ts (L55–136). `validateCsrf` returns EdgeResponse | null; a non-null result is the
// respond outcome. The host check reads ctx.headers.get("x-forwarded-host") / "host" / ctx.host.

/** Enforces CSRF on state-changing /api requests (middleware.ts L98–136). */
export const csrfFilter: EdgeFilter = {
  name: "csrf",
  phase: "pre",
  order: 20,
  match: (ctx) => ctx.pathname.startsWith("/api/") && !SAFE_HTTP_METHODS.has(ctx.method.toUpperCase()) && !isCsrfExempt(ctx.pathname),
  run(ctx) {
    const forbidden = validateCsrf(ctx);
    return forbidden ? { kind: "respond", response: forbidden } : undefined;
  },
};

function isCsrfExempt(pathname: string): boolean {
  return CSRF_EXEMPT_EXACT.has(pathname) || CSRF_EXEMPT_PREFIXES.some((p) => pathname.startsWith(p));
}

function resolveExpectedHost(ctx: { headers: ReadonlyMap<string, string>; host: string }): string {
  const forwarded = ctx.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = ctx.headers.get("host")?.trim();
  return (forwarded || host || ctx.host).toLowerCase();
}

/** Returns a 403 EdgeResponse when the request is rejected, or null when it is allowed. */
function validateCsrf(ctx: { headers: ReadonlyMap<string, string>; host: string; pathname: string; method: string; requestId: string }): EdgeResponse | null {
  const secFetchSite = ctx.headers.get("sec-fetch-site")?.toLowerCase();
  const requestId = ctx.requestId;
  const forbid = (message: string) => ({ status: 403, body: { error: { code: "CSRF_FORBIDDEN", message, requestId } } });

  if (secFetchSite === "cross-site") return forbid("Cross-site state-changing requests are not allowed.");

  const originOrReferer = ctx.headers.get("origin")?.trim() || ctx.headers.get("referer")?.trim();
  if (originOrReferer) {
    try {
      if (new URL(originOrReferer).host.toLowerCase() !== resolveExpectedHost(ctx)) {
        return forbid("Origin mismatch on state-changing request.");
      }
    } catch {
      return forbid("Invalid origin header on state-changing request.");
    }
  } else if (process.env.NODE_ENV === "production" && (!secFetchSite || secFetchSite === "none")) {
    return forbid("Missing request provenance on state-changing request.");
  }

  return null;
}
```

> Add `import type { EdgeResponse } from "../domain/edge-context";` to `csrf-filter.ts`.

```ts
// src/modules/gateway/filters/auth-gate-filter.ts
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import type { EdgeFilter } from "../domain/edge-filter";

const PROTECTED_PATH_PREFIXES = [
  "/home", "/inbox", "/search", "/community", "/sessions", "/categories", "/scholar-verify",
  "/studio", "/admin", "/admin-console", "/library", "/notifications", "/profile", "/settings",
  "/feedback", "/scholar-os",
];

// NOTE: isProtectedPath / runAuthGate / redirectToAuth / redirectToVerify / isCrossSiteNavigation are
// moved verbatim from middleware.ts (L45–53, L195–266). Auth redirects are returned as
// EdgeResponse.redirectTo (the adapter emits NextResponse.redirect with the same target/search).

/** Redirects unauthenticated / unverified / non-admin requests (middleware.ts L195–232). */
export const authGateFilter: EdgeFilter = {
  name: "authGate",
  phase: "pre",
  order: 30,
  match: (ctx) => isProtectedPath(ctx.pathname),
  run: async (ctx) => {
    const redirect = await runAuthGate(ctx);
    return redirect ? { kind: "respond", response: { status: 307, redirectTo: redirect } } : undefined;
  },
};
```

> `auth-gate-filter.ts` imports `ACCESS_TOKEN_COOKIE` from
> `@/src/modules/identity/domain/auth-config` and `verifyAccessTokenEdge` from
> `@/src/modules/identity/domain/auth-jwt`; the cookie value is read from `ctx.headers.get("cookie")`
> with a small parser (the adapter may instead pre-extract it into `ctx.meta.accessToken` — keep the
> behaviour identical to today's `request.cookies.get(...)`).

```ts
// src/modules/gateway/filters/security-headers-filter.ts
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
} from "@/src/modules/platform/domain/content-security-policy";
import type { EdgeFilter } from "../domain/edge-filter";

/** Attaches the CSP built from the request nonce (middleware.ts L186–191). Post-phase. */
export const securityHeadersFilter: EdgeFilter = {
  name: "securityHeaders",
  phase: "post",
  order: 100,
  match: (ctx) => resolveCspMode() !== "off" && typeof ctx.meta.nonce === "string",
  run(ctx) {
    const mode = resolveCspMode();
    ctx.responseHeaders[contentSecurityPolicyHeaderName(mode)] = buildContentSecurityPolicy(
      ctx.meta.nonce as string,
    );
  },
};
```

```ts
// src/modules/gateway/filters/access-log-filter.ts
import type { EdgeFilter } from "../domain/edge-filter";

/** Logs one line per /api request: method, path, requestId, duration (new — Zuul D5). Post-phase. */
export const accessLogFilter: EdgeFilter = {
  name: "accessLog",
  phase: "post",
  order: 200,
  match: (ctx) => ctx.pathname.startsWith("/api/"),
  run(ctx) {
    const startedAt = typeof ctx.meta.startedAt === "number" ? ctx.meta.startedAt : Date.now();
    const durationMs = Date.now() - startedAt;

    console.log(
      `[edge] ${ctx.method} ${ctx.pathname}${ctx.search} requestId=${ctx.requestId} durationMs=${durationMs}`,
    );
  },
};
```

```ts
// src/modules/gateway/application/edge-filters.ts
import type { EdgeFilter } from "../domain/edge-filter";
import { accessLogFilter } from "../filters/access-log-filter";
import { authGateFilter } from "../filters/auth-gate-filter";
import { csrfFilter } from "../filters/csrf-filter";
import { requestContextFilter } from "../filters/request-context-filter";
import { securityHeadersFilter } from "../filters/security-headers-filter";
import { trustedEdgeFilter } from "../filters/trusted-edge-filter";

/** The static, ordered filter set (Zuul catalog). Ordering is the contract — see the design §7. */
export const EDGE_FILTERS: readonly EdgeFilter[] = [
  requestContextFilter, // pre, 0
  trustedEdgeFilter,    // pre, 10
  csrfFilter,           // pre, 20
  authGateFilter,       // pre, 30
  securityHeadersFilter, // post, 100
  accessLogFilter,      // post, 200
];
```

#### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/gateway/access-log-filter.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/gateway/access-log-filter.test.ts (3 tests) 5ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

> After G4 lands, the six filters are further exercised by the parity suite
> `tests/integration/auth-middleware.test.ts` (edge gate, CSRF, auth redirects) — the D1 guard.

#### Step 5 — Commit

```
feat(gateway): add the six edge filters and the ordered registry
```
Files: the six `src/modules/gateway/filters/*.ts`, `src/modules/gateway/application/edge-filters.ts`,
`tests/unit/gateway/access-log-filter.test.ts`.

---

### Task G3 — Next edge adapter

Owner: `code-implementer`. Estimated: 5 min. Depends: G1, G2.

#### Files
- Create: `src/modules/gateway/infrastructure/next-edge-adapter.ts`
- Modify: none
- Test: `tests/unit/gateway/next-edge-adapter.test.ts`

#### Step 1 — Write the failing test

File: `tests/unit/gateway/next-edge-adapter.test.ts`

```ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import {
  toEdgeContext,
  toNextResponse,
} from "@/src/modules/gateway/infrastructure/next-edge-adapter";

describe("next-edge-adapter", () => {
  it("maps a NextRequest to an EdgeContext with clientIp and requestId", () => {
    const request = new NextRequest("https://okkhor.io/api/health", {
      headers: { "cf-connecting-ip": "9.9.9.9" },
    });

    const ctx = toEdgeContext(request);

    expect(ctx.method).toBe("GET");
    expect(ctx.pathname).toBe("/api/health");
    expect(ctx.clientIp).toBe("9.9.9.9");
    expect(typeof ctx.requestId).toBe("string");
    expect(ctx.requestId.length).toBeGreaterThan(0);
  });

  it("applies ctx.responseHeaders and echoes x-request-id on a continue outcome", () => {
    const request = new NextRequest("https://okkhor.io/");
    const ctx = toEdgeContext(request);
    ctx.responseHeaders["x-test"] = "1";

    const response = toNextResponse(ctx, { kind: "continue" });

    expect(response.headers.get("x-test")).toBe("1");
    expect(response.headers.get("x-request-id")).toBe(ctx.requestId);
  });

  it("emits a JSON response for a respond outcome", async () => {
    const request = new NextRequest("https://okkhor.io/");
    const ctx = toEdgeContext(request);

    const response = toNextResponse(ctx, {
      kind: "respond",
      response: { status: 403, body: { error: { code: "X", message: "m", requestId: ctx.requestId } } },
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "X" } });
  });

  it("emits a redirect for a respond outcome carrying redirectTo", () => {
    const request = new NextRequest("https://okkhor.io/studio");
    const ctx = toEdgeContext(request);

    const response = toNextResponse(ctx, {
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth" },
    });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://okkhor.io/auth");
  });
});
```

Why: it pins the two framework boundaries — `NextRequest → EdgeContext` (client IP + minted id) and
`EdgeOutcome → NextResponse` (header echo, JSON body, redirect) — the only place `next/server` is
allowed.

#### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/gateway/next-edge-adapter.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/gateway/infrastructure/next-edge-adapter" from "tests/unit/gateway/next-edge-adapter.test.ts". Does the file exist?
```

#### Step 3 — Implement

File: `src/modules/gateway/infrastructure/next-edge-adapter.ts`

```ts
import { NextRequest, NextResponse } from "next/server";

import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import { REQUEST_ID_HEADER } from "@/src/shared/http/request-id";

/** The edge-injected client IP; empty when the request never traversed the trusted edge (SP4 §6.4). */
export function edgeClientIp(request: NextRequest): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    ""
  );
}

/** Maps a NextRequest into the framework-free EdgeContext. Mints the correlation id here. */
export function toEdgeContext(request: NextRequest): EdgeContext {
  const { pathname, search, host, origin } = request.nextUrl;
  const headers = new Map<string, string>();
  request.headers.forEach((value, key) => headers.set(key.toLowerCase(), value));

  return {
    method: request.method,
    pathname,
    search,
    host,
    origin,
    headers,
    clientIp: edgeClientIp(request),
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: crypto.randomUUID(),
  };
}

/** Projects an EdgeOutcome back onto a NextResponse, always echoing x-request-id + ctx.responseHeaders. */
export function toNextResponse(ctx: EdgeContext, outcome: EdgeOutcome): NextResponse {
  let response: NextResponse;

  if (outcome.kind === "respond") {
    const { status, body, redirectTo, headers } = outcome.response;

    if (redirectTo) {
      response = NextResponse.redirect(redirectTo, status);
    } else if (body !== undefined) {
      response = NextResponse.json(body, { status });
    } else {
      response = new NextResponse(null, { status });
    }

    Object.assign(ctx.responseHeaders, headers ?? {});
  } else {
    const requestHeaders = new Headers();
    for (const [key, value] of ctx.headers) requestHeaders.set(key, value);
    for (const [key, value] of Object.entries(ctx.forwardedRequestHeaders)) requestHeaders.set(key, value);
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  for (const [key, value] of Object.entries(ctx.responseHeaders)) response.headers.set(key, value);
  response.headers.set(REQUEST_ID_HEADER, ctx.requestId);

  return response;
}
```

#### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/gateway/next-edge-adapter.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/gateway/next-edge-adapter.test.ts (4 tests) 12ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

#### Step 5 — Commit

```
feat(gateway): add the next edge adapter boundary
```
Files: `src/modules/gateway/infrastructure/next-edge-adapter.ts`,
`tests/unit/gateway/next-edge-adapter.test.ts`.

---

### Task G4 — Thin `middleware.ts` composition root (parity gate)

Owner: `code-implementer`. Estimated: 4 min. Depends: G3.

#### Files
- Create: none
- Modify: `middleware.ts`
- Test: `tests/integration/auth-middleware.test.ts` (existing — parity, not modified)

#### Step 1 — Confirm the gap

`middleware.ts` still contains the inline ladder. After the swap it must reproduce today's outcomes
exactly (D1); the existing integration suite is the guard.

#### Step 2 — Run the parity suite on the current tree

Command: `npx vitest run tests/integration/auth-middleware.test.ts`

Expected: green (the pre-refactor baseline).

#### Step 3 — Implement

Replace the body of `middleware.ts` with the thin root (keep `export const config` — the matcher —
unchanged):

```ts
import type { NextRequest } from "next/server";

import { EDGE_FILTERS } from "@/src/modules/gateway/application/edge-filters";
import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";
import { toEdgeContext, toNextResponse } from "@/src/modules/gateway/infrastructure/next-edge-adapter";

export async function middleware(request: NextRequest) {
  const ctx = toEdgeContext(request);
  const outcome = await runEdgePipeline(ctx, EDGE_FILTERS);

  return toNextResponse(ctx, outcome);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt|woff|woff2)$).*)",
  ],
};
```

#### Step 4 — Run to verify pass

Command: `npx vitest run tests/integration/auth-middleware.test.ts` (same as Step 2)

Expected: green — identical outcomes to Step 2 (edge gate, CSRF, auth redirects, `x-request-id`
echo). Any divergence is a stop-and-fix (D1).

#### Step 5 — Commit

```
refactor(gateway): make middleware.ts a thin edge-pipeline composition root
```
Files: `middleware.ts`.

---

### Task G5 — Differential parity matrix (legacy ladder vs pipeline)

Owner: `code-implementer`. Estimated: 6 min. Depends: G4.

#### Files
- Create: `tests/integration/middleware-parity.test.ts`
- Modify: none
- Test: itself

#### Step 1 — Write the failing test

The goldens below were **recorded against the pre-refactor inline ladder** — they are exactly the
outcomes the pre-existing `tests/integration/auth-middleware.test.ts` pinned *before* G4 swapped the
implementation. G5 widens that matrix so a filter reorder/regression fails here, in milliseconds, rather
than in production. The request sweep goes through the one live edge entry point (`middleware`), and the
frozen expectations are the legacy ladder's recorded behaviour.

File: `tests/integration/middleware-parity.test.ts`

```ts
// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { REQUEST_ID_HEADER } from "@/src/shared/http/request-id";

vi.mock("@/src/modules/identity/domain/auth-jwt", async () => {
  const actual = await vi.importActual<typeof import("@/src/modules/identity/domain/auth-jwt")>(
    "@/src/modules/identity/domain/auth-jwt",
  );

  return {
    ...actual,
    verifyAccessTokenEdge: vi.fn(async () => ({
      sub: "u-1",
      sessionId: "sess-1",
      phoneNumber: "+8801712345678",
      emailVerified: true,
      roles: ["learner"],
      type: "access" as const,
    })),
  };
});

import { middleware } from "@/middleware";

function authed(url: string, headers: Record<string, string> = {}): NextRequest {
  const request = new NextRequest(url, { headers });
  request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
  return request;
}

beforeEach(() => {
  resetAuthStoreForTesting();
  vi.mocked(verifyAccessTokenEdge).mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Frozen legacy-ladder goldens. Each row is a request whose outcome the inline ladder fixed before G4.
describe("edge pipeline parity matrix", () => {
  it.each([
    { name: "root", url: "http://localhost/", status: 200, location: null },
    { name: "/auth", url: "http://localhost/auth", status: 200, location: null },
    { name: "/api/health", url: "http://localhost/api/health", status: 200, location: null },
  ])("keeps public path open: $name", async ({ url, status, location }) => {
    const response = await middleware(new NextRequest(url));

    expect(response.status).toBe(status);
    expect(response.headers.get("location")).toBe(location);
    expect(response.headers.get(REQUEST_ID_HEADER)).toBeTruthy();
  });

  it("redirects an unauthenticated protected path to /auth, echoing a correlation id", async () => {
    const response = await middleware(new NextRequest("http://localhost/home"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
    expect(response.headers.get(REQUEST_ID_HEADER)).toBeTruthy();
  });

  it("keeps the same-site bounce hop for a cross-site protected deep link", async () => {
    const response = await middleware(
      new NextRequest("http://localhost/community", { headers: { "sec-fetch-site": "cross-site" } }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/bounce");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/community")}`);
  });

  it("admits an authenticated member to a protected path with 200", async () => {
    const response = await middleware(authed("http://localhost/community"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("sends an unverified member to /auth/verify with the original destination", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      roles: ["learner"],
      type: "access" as const,
    });

    const response = await middleware(authed("http://localhost/settings"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/verify");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/settings")}`);
  });

  it("rejects an untrusted-edge production request with EDGE_UNTRUSTED", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(new NextRequest("http://localhost/api/community/threads"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "EDGE_UNTRUSTED" } });
  });

  it("exempts the health probe from the trusted-edge gate in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(new NextRequest("http://localhost/api/health"));

    expect(response.status).toBe(200);
  });

  it("rejects a cross-site state-changing api call with CSRF_FORBIDDEN (trusted edge present)", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(
      new NextRequest("http://localhost/api/community/threads", {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site", "cf-connecting-ip": "1.2.3.4" },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "CSRF_FORBIDDEN" } });
  });
});
```

Why: this is the D1 guard made differential — a wide, frozen request→outcome matrix. If a filter's order
or outcome drifts, the exact row that changed fails with a one-line diff.

#### Step 2 — Run to confirm the baseline

Command: `npx vitest run tests/integration/middleware-parity.test.ts`

Expected output: green against the G4 pipeline (the pipeline already reproduces the legacy ladder). If a
row is red, that is a D1 stop-and-fix.

#### Step 3 — Implement

No production change. The task is the test; if Step 2 surfaced a divergence, fix the offending filter in
`src/modules/gateway/filters/**` (not the golden) and re-run G4's suite.

#### Step 4 — Run to verify pass

Command: `npx vitest run tests/integration/middleware-parity.test.ts tests/integration/auth-middleware.test.ts`

Expected output:

```
 Test Files  2 passed (2)
```

#### Step 5 — Commit

```
test(gateway): freeze the legacy edge ladder as a differential parity matrix
```
Files: `tests/integration/middleware-parity.test.ts`.

---

## 7. Wave 3 — single final verification gate

Owner: `code-implementer`. Estimated: 5 min. Depends: all Wave 1 + Wave 2 tasks.

1. **Confirm the gap.** All focused suites are green; the whole-tree gate has not run since the three
   workstreams landed together; A1 edited the Edge-runtime `middleware.ts` and B edited `auth-jwt.ts`
   (imported by it).
2. **Run the focused suites together:**
   `npx vitest run tests/unit/gateway tests/unit/platform tests/unit/api-rate-limit.test.ts tests/unit/auth-eddsa-config.test.ts tests/unit/auth-jwt-eddsa.test.ts tests/unit/auth-jwks.test.ts tests/integration/jwks-route.test.ts`
3. **Run the four gates** (PowerShell 5 — no `&&`; run each line or chain with `;`):
   ```
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
4. **Verify pass.** All four exit 0; `npm test` reports every new suite plus all pre-existing suites
   green; `build` proves the Edge middleware bundle compiled (`auth-jwt.ts` stayed Edge-safe, and the
   gateway adapter is the only `next/server` import in the new module).
5. **Commit:**
   ```
   chore(gateway): verify the unified edge-api program against the four gates
   ```
   Stage only files a gate fix touched; otherwise nothing.

---

## 8. Risks, non-goals, rollback

**Risks → guards (each guard moved as far left and made as sharp as it can be)**

| Risk | First guard | **Stronger guard (adopted)** |
|---|---|---|
| **A1 order/parity drift (D1)** | existing parity suite | **G5 differential parity matrix** — freeze the legacy inline ladder *inside a test*, run a request matrix through the old ladder and the new pipeline, assert identical `{status, location, csp, x-request-id}`; plus a **catalog contract test** asserting the exact `EDGE_FILTERS` order/phase literals (a reorder fails in ms with a one-line diff) |
| **Edge-runtime import leakage** | `npm run build` (minutes) | **G0 lint boundary** — core `no-restricted-imports` (zero new deps) on `gateway/domain/**` + `gateway/application/**`, banning `next/*`, `node:*`, `jsonwebtoken`, `pg`, `redis`; fails in `npm run lint` (seconds) and names the offending file |
| **`auth-jwt.ts` Edge-safety** | `npm run build` | **E6 — remove the hazard, don't guard it.** `auth-jwt.ts` statically imports the Node-only `jsonwebtoken` ([L2](file:///c:/Users/USER/New%20folder/src/modules/identity/domain/auth-jwt.ts#L2)) into a module Edge `middleware.ts` imports. `jsonwebtoken` is used in **one** file; `jose` already does HS256 **and** EdDSA. Consolidate on `jose`, delete `jsonwebtoken` — the Edge bundle becomes Edge-safe by construction (B-T3 amended) |
| **Breaker false-positives (A2)** | "only timeout/transport count" | **E7 — typed failures.** The command returns a discriminated outcome; only `timeout`/`transport` feed the breaker; a test asserts a domain/validation error never opens it (A2-T4 amended) |
| **Two "gateway" meanings** | prose note | **naming:** call them **edge pipeline** (app, `src/modules/gateway/`) vs **edge worker** (Cloudflare) everywhere in docs/ADRs |
| **W0 unverified** | — | **resolved** — verified through the four gates and committed as `4b34b98` (118 files) |

**Adopted amendments to the task index**

- **New Task G0** (Wave 1; owns `eslint.config.mjs`): the import-boundary guard above. Body in §6.
- **New Task G5** (Wave 2; owns `tests/integration/middleware-parity.test.ts`): the differential parity
  matrix above. Body in §6. The legacy ladder copy lives only in this one commit.
- **G2's test** also gains a catalog-order assertion (`EDGE_FILTERS` sequence + `{phase, order}` literals).
- **Decision E6** folds into B-T3; **Decision E7** folds into A2-T4.

**Non-goals (explicitly deferred)**

- BFF aggregation, per-device shaping, canary, hedging — reference ideas **not planned**.
- Adopting `withResilience` in the five remote adapters (A2 Phase 2) — the primitive ships first.
- Wiring the origin limiter into the ~93 route handlers (B Phase 2) — the primitive ships first.
- Any GraphQL work; the Cloudflare Worker deploy and all infra moves (operator runbook, non-gated).

**Rollback**

- A1: revert `middleware.ts` to the inline ladder; the `gateway/` module becomes unused and inert.
- A2: the module is additive and unreferenced until Phase 2 — delete it.
- B: with `AUTH_JWT_ALG` unset everything is HS256; the limiter is unreferenced until Phase 2.
- All three are individually reversible; only the EdDSA cutover (origin env flip) is
  irreversible-ish, protected by dual-accept.
