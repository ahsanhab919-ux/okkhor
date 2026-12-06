# Zuul-Style Edge Gateway Pipeline — Design

**Date:** 2026-12-06
**Status:** Proposed (design) — pending review
**Origin:** brainstorming session on Netflix Zuul (`Netflix/zuul`, video `HZa7zxpNvGA`)
**Related:** [2026-12-04-api-gate-matrix-design.md](./2026-12-04-api-gate-matrix-design.md) (auth-gate test matrix), [2026-12-02-selfhost-production-go-live-design.md](./2026-12-02-selfhost-production-go-live-design.md) (Cloudflare + Caddy edge), [2026-12-06-outbound-resilience-command-design.md](./2026-12-06-outbound-resilience-command-design.md) (companion: outbound resilience command)

## 1. Context

Netflix Zuul is an L7 application gateway: a single door in front of many services that runs an
ordered **filter pipeline** for routing, monitoring, resiliency, and security. The mechanism is
`Filter` + `FilterType` (pre / route / post) + order + `ShouldFilter`, executed by a filter-chain
runner, with Passport as the tracing spine.

Okkhor is **not** a service fleet. It is one Next.js 15 monolith whose edge is already three layers:
Cloudflare (trusted-edge IP), Caddy (TLS, in the Compose stack), and
[`middleware.ts`](../../../middleware.ts). That middleware is the real "gateway" today, and it already
performs the cross-cutting jobs Zuul's *pre*/*post* filters exist for:

- mints the per-request correlation id (`x-request-id`) and echoes it;
- gates production traffic that did not traverse the trusted edge (`EDGE_UNTRUSTED`);
- enforces CSRF on state-changing requests;
- runs the page-level auth gate (access token → email-verified → admin) with redirects;
- attaches the CSP + nonce security header.

It is also a **growing if/else ladder**: five concerns inline today, more queued (transforms,
observability). The failure mode is the one Zuul's design avoids — concerns tangled in order-sensitive
conditionals that only integration tests can reach.

**Decision (approved in brainstorming):** adopt Zuul's **filter-pipeline pattern** at Okkhor's existing
edge, not Zuul's product. No JVM, no origin pools, no discovery, no new runtime.

## 2. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Behavior-preserving refactor first.** The existing five concerns move into filters with identical order and identical outcomes. | The refactor's value is structure + testability; changing behavior at the same time would confound both. |
| D2 | **Framework-free pipeline under `src/modules/gateway/`.** Only an adapter imports `next/server`. | ADR-001: `app/**` is the composition root; domain/application stay framework-free. |
| D3 | **Phase model `"pre" \| "post"` + explicit `order` + `match(ctx)`.** | Mirrors Zuul's `FilterType` + order + `ShouldFilter`; makes the pipeline's composition enumerable and reviewable. |
| D4 | **Pre filters may short-circuit (`respond`); post filters annotate only.** | Matches Zuul: pre filters can end the request; post filters run on the way out to shape the response. |
| D5 | **One new filter: `accessLog` (post).** Method, path, status, duration, requestId. | The only genuinely-missing, edge-safe gateway concern; pure observability, no new dependency. |
| D6 | **No rate-limit filter. Volumetric limiting stays at Cloudflare.** | See §4 — an edge-runtime filter cannot reuse the Node-only Redis counter; Cloudflare is the correct layer. |
| D7 | **No dynamic filter loading / route-config table / discovery.** | The filter set is a static, compiled list. Dynamic loading is Zuul complexity Okkhor does not have a use for. |
| D8 | **Route handlers are untouched.** | The "origin" is the app itself; the gateway runs *before* routing, exactly as today. |
| D9 | **Per-filter failure isolation.** A filter that throws is caught by the runner and turned into a `500` with the uniform error envelope (`EDGE_FILTER_FAILED`). | Zuul isolates a failing filter; today an unhandled throw in the inline ladder 500s the whole middleware. One bad filter must not wedge the edge. This is the single intentional behavior addition to the D1 refactor. |

## 3. Zuul → Okkhor mapping

| Zuul concept | Okkhor equivalent |
|---|---|
| Inbound ("pre") filters | `requestContext`, `trustedEdge`, `csrf`, `authGate` |
| Endpoint / route filters | the Next.js router + route handlers (the "origin") |
| Outbound ("post") filters | `securityHeaders`, `accessLog` |
| `FilterType` + order + `ShouldFilter` | `phase` + `order` + `match(ctx)` |
| `ZuulFilterChainRunner` | `runEdgePipeline(ctx, filters)` |
| Passport (tracing) | `x-request-id` propagation (already present) |
| RateLimit / Origin throttling | Cloudflare L7 rate rules (edge) + existing app-layer auth throttle |

## 4. The one real constraint — rate limiting at the edge

Next.js middleware runs on the **Edge runtime**. Okkhor's counter,
[`ephemeral-store.ts`](../../../src/modules/platform/infrastructure/ephemeral-store.ts), depends on the
`redis` npm package, which is **Node-only** — it cannot be imported into edge middleware. Therefore a
rate-limit *filter* in this pipeline cannot reuse the existing counter. The options were:

1. **Keep rate limiting at Cloudflare (chosen).** Cloudflare sits in front of every request, enforces
   L7 rate rules and WAF without invoking the app, and is the correct layer for volumetric protection
   of public endpoints. The existing app-layer auth throttle (`enforceAuthRateLimit`) is unchanged.
2. Edge-safe counter in the pipeline — needs Cloudflare KV / Durable Objects (a Workers dependency) or
   Node-runtime middleware (`experimental.nodeMiddleware`) plus a per-request Redis round trip at the
   edge. More surface and latency than it is worth. **Deferred, not adopted.**
3. **In-memory token bucket (zero-dependency, edge-safe).** A framework-free, per-**instance** token
   bucket — the `tokenBucket.js` pattern in the reference repo — needs no Redis and runs in edge
   middleware. Because it is per instance, not global, it is a **secondary** limit behind Cloudflare,
   not a replacement. **Available but not adopted** — D6 stands: volumetric protection stays at
   Cloudflare.

This constraint is stated explicitly so the spec does not imply the Redis counter works at the edge.
The outbound counterpart of this resilience toolkit is the companion
[outbound resilience command](./2026-12-06-outbound-resilience-command-design.md), which lives in the
Node runtime and is out of scope here.

## 5. Module layout (`src/modules/gateway/`)

```
src/modules/gateway/
  domain/
    edge-context.ts      # EdgeContext, EdgeOutcome, EdgeResponse (framework-free)
    edge-filter.ts       # EdgeFilter interface, EdgePhase
  application/
    edge-pipeline.ts     # runEdgePipeline(ctx, filters)
    edge-filters.ts      # EDGE_FILTERS registry (the static, ordered list)
  filters/
    request-context-filter.ts   # mints requestId + nonce; sets forwarded request headers
    trusted-edge-filter.ts      # EDGE_UNTRUSTED gate
    csrf-filter.ts              # CSRF enforcement
    auth-gate-filter.ts         # page auth gate + redirects
    security-headers-filter.ts  # CSP + nonce (post)
    access-log-filter.ts        # request/status/duration log (post, new)
  infrastructure/
    next-edge-adapter.ts        # the ONLY next/server import: NextRequest <-> EdgeContext/Outcome
```

`middleware.ts` becomes a thin composition root:

```ts
export async function middleware(request: NextRequest) {
  const ctx = toEdgeContext(request);
  const outcome = await runEdgePipeline(ctx, EDGE_FILTERS);
  return toNextResponse(ctx, outcome);
}
```

## 6. Core types

```ts
// domain/edge-context.ts
export interface EdgeContext {
  readonly method: string;
  readonly pathname: string;
  readonly search: string;
  readonly host: string;
  readonly headers: ReadonlyMap<string, string>;
  readonly clientIp: string;                          // from cf-connecting-ip / x-real-ip
  readonly forwardedRequestHeaders: Record<string, string>; // set on the downstream request
  readonly responseHeaders: Record<string, string>;   // set on whatever response is returned
  readonly meta: Record<string, unknown>;             // carry bag (nonce, start time)
  requestId: string;
}

export interface EdgeResponse {
  status: number;
  body?: unknown;                 // serialized as JSON by the adapter
  headers?: Record<string, string>;
  redirectTo?: string;            // when set, the adapter emits a redirect
}

export type EdgeOutcome =
  | { kind: "continue" }
  | { kind: "respond"; response: EdgeResponse };
```

```ts
// domain/edge-filter.ts
export type EdgePhase = "pre" | "post";

export interface EdgeFilter {
  readonly name: string;
  readonly phase: EdgePhase;
  readonly order: number;
  match(ctx: EdgeContext): boolean;
  run(ctx: EdgeContext): Promise<EdgeOutcome | void> | EdgeOutcome | void;
}
```

```ts
// application/edge-pipeline.ts
export async function runEdgePipeline(
  ctx: EdgeContext,
  filters: readonly EdgeFilter[],
): Promise<EdgeOutcome> {
  const byOrder = (a: EdgeFilter, b: EdgeFilter) => a.order - b.order;
  let outcome: EdgeOutcome = { kind: "continue" };

  for (const filter of filters.filter((f) => f.phase === "pre").sort(byOrder)) {
    if (!filter.match(ctx)) continue;
    ctx.meta.filtersRun = [...((ctx.meta.filtersRun as string[]) ?? []), filter.name];
    let result: EdgeOutcome | void;
    try {
      result = await filter.run(ctx);
    } catch {
      // D9: one bad filter must not wedge the edge.
      return { kind: "respond", response: filterFailure(ctx, filter) }; // 500 + EDGE_FILTER_FAILED
    }
    if (result?.kind === "respond") {
      outcome = result;
      break;
    }
  }

  for (const filter of filters.filter((f) => f.phase === "post").sort(byOrder)) {
    if (!filter.match(ctx)) continue;
    ctx.meta.filtersRun = [...((ctx.meta.filtersRun as string[]) ?? []), filter.name];
    try {
      await filter.run(ctx); // post filters annotate ctx.responseHeaders / ctx.meta only
    } catch {
      // A post filter cannot change the outcome; record and continue.
      ctx.meta.filterErrors = [...((ctx.meta.filterErrors as string[]) ?? []), filter.name];
    }
  }

  return outcome;
}
```

`filterFailure(ctx, filter)` builds a `500` whose body is the uniform envelope
(`{ error: { code: "EDGE_FILTER_FAILED", message, requestId: ctx.requestId } }`).

## 7. Filter catalog

| Filter | Phase | Order | Source today | Behavior (unchanged unless noted) |
|---|---|---|---|---|
| `requestContext` | pre | 0 | inline L147–153 | mints `requestId` + `nonce`; sets `x-request-id`/`x-nonce` on the forwarded request |
| `trustedEdge` | pre | 10 | L159–175 | production 403 `EDGE_UNTRUSTED` when no edge IP; health paths exempt |
| `csrf` | pre | 20 | L98–136 | 403 on cross-site / origin mismatch / missing provenance |
| `authGate` | pre | 30 | L195–232 | redirects to `/auth` or `/auth/verify` per token + email-verified + admin |
| `securityHeaders` | post | 100 | L186–191 | attaches CSP (mode-gated) built from `ctx.meta.nonce` |
| `accessLog` | post | 200 | **new** | logs `method path outcome durationMs requestId` for `/api/*` |

The response header echo (`x-request-id`, L184) moves into the adapter, which always applies
`ctx.responseHeaders` to the returned response.

**Access-log status caveat.** Middleware cannot observe a downstream handler's final status for a
pass-through request, so `accessLog` records the **edge decision** — a redirect target or an error
status the pipeline produced — and `pass` when the pipeline continues. Handler-level response status
stays with the route handler, not this filter.

**Filter-failure isolation & trace (D9).** The runner records the names it ran on `ctx.meta.filtersRun`
(and any post-filter throws on `ctx.meta.filterErrors`) — a cheap observability trace. A filter that
throws becomes a `500` with the uniform envelope (`EDGE_FILTER_FAILED`) instead of an unhandled
middleware error. This is the one intentional behavior *addition* of an otherwise behavior-preserving
(D1) refactor, and the only behavior the new unit tests assert beyond parity.

## 8. Non-goals

- No JVM/Zuul service, no Netty, no origin connection pools, no service discovery.
- No in-pipeline rate limiting (see §4); no change to `enforceAuthRateLimit` or auth throttling.
- No dynamic filter loading, no runtime filter config, no route-config table.
- No change to route handlers, the matcher, or any observable response for existing paths.
- No new dependency.

## 9. Files

| File | Change |
|---|---|
| `src/modules/gateway/domain/edge-context.ts` | new — context + outcome types |
| `src/modules/gateway/domain/edge-filter.ts` | new — `EdgeFilter` interface |
| `src/modules/gateway/application/edge-pipeline.ts` | new — `runEdgePipeline` |
| `src/modules/gateway/application/edge-filters.ts` | new — `EDGE_FILTERS` registry |
| `src/modules/gateway/filters/*.ts` | new — six filters (catalog §7) |
| `src/modules/gateway/infrastructure/next-edge-adapter.ts` | new — the only `next/server` import |
| `middleware.ts` | edit — thin composition root |
| `tests/unit/gateway/edge-pipeline.test.ts` | new — ordering, short-circuit, post-phase annotation |
| `tests/unit/gateway/access-log-filter.test.ts` | new — log shape |
| `tests/unit/gateway/filter-failure.test.ts` | new — a throwing filter → `500` `EDGE_FILTER_FAILED`; `filtersRun` trace |

## 10. Verification

1. `npm run typecheck` — the adapter isolates `next/server`; domain/application stay framework-free.
2. `npm run lint` — no new warnings.
3. `npm test` — the existing edge suites stay green, in particular
   [`tests/integration/auth-middleware.test.ts`](../../../tests/integration) (edge gate, CSRF, auth
   redirects) and the [api-gate-matrix](./2026-12-04-api-gate-matrix-design.md) outcomes. This is the
   parity gate for D1.
4. `npm run build` — agent-runtime/bundling accepts edge-safe imports.
5. New unit tests cover the runner (order, short-circuit, post-phase filtering), the access-log shape,
   and filter-failure isolation (D9) — the coverage the old inline ladder could not offer.

## 11. Risks

- **Order/parity drift.** The refactor must reproduce today's order exactly; the integration suites
  are the guard. Any divergence is a stop-and-fix.
- **Edge-runtime import leakage.** A stray `next/server` or Node import inside `domain/`/`application/`
  breaks the runtime; the adapter is the single allowed boundary, enforced by review + `npm run build`.
- **Redirect semantics.** `authGate` produces redirects (including the cross-site `/auth/bounce` hop);
  the adapter must emit them with the same status and headers as today.
- **Nonce/CSP coupling.** `securityHeaders` (post) reads the nonce minted by `requestContext` (pre) via
  `ctx.meta`; this ordering dependency is intentional and must stay.
- **The D9 addition.** Every filter keeps today's outcome (D1); the only new behavior is the `500`
  `EDGE_FILTER_FAILED` envelope where an unhandled throw previously propagated. It must be verified as
  a deliberate addition, not mistaken for parity.
