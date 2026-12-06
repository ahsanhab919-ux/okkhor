# Outbound Resilience Command — Design

**Date:** 2026-12-06
**Status:** Proposed (design) — pending review
**Origin:** brainstorming on the Netflix-style edge reference (`reference/01 - API Gateway Explained What a Netflix-Style Edge Really Does - source (1) (1)/`, video `HZa7zxpNvGA`); companion to [2026-12-06-zuul-edge-gateway-pipeline-design.md](./2026-12-06-zuul-edge-gateway-pipeline-design.md)
**Related:** ADR-005 (Redis is cache/ephemeral only), ADR-011 (application-layer authorization is authoritative)

## 1. Context

The reference is a Zuul-style gateway, but its most portable idea is not the proxy — it is the
**command**: every call to a remote dependency goes through one wrapper that applies a **timeout**, a
**bulkhead** (bounded concurrency), a **circuit breaker**, and a **fallback**, so that "one sick
dependency costs one piece of the response rather than the response"
(`src/commands/originCommand.js`, with `circuitBreaker.js`, `bulkhead.js`, `hedge.js`).

Okkhor has no such wrapper. Each genuinely-remote dependency hand-rolls the same
`AbortController` + `setTimeout` block, with **no breaker, no concurrency bound, and no shared
fallback**:

| Dependency | Adapter | Today |
|---|---|---|
| AI summarization | `summarization/infrastructure/openrouter-summary-provider.ts`, `gemini-summary-provider.ts` | per-call abort → throws `AI_SUMMARY_FAILED` (502) |
| Email gateway | `platform/infrastructure/email-notification-channel.ts` | per-call abort (default 10s) → throws |
| SMS gateway | `platform/infrastructure/sms-notification-channel.ts` | per-call abort → throws |
| Breach check (HIBP) | `identity/infrastructure/password-breach-hibp.ts` | per-call abort (2.5s) → throws; caller fails open |
| Object storage (R2) | `media/infrastructure/r2-object-store.ts` (+ `sigv4.ts`) | S3 PUT/GET; no timeout, no breaker |

Consequences today:

- A hung provider is re-attempted on **every** request; nothing stops the hammering.
- Nothing bounds how many calls one slow dependency holds, so a slow gateway can exhaust sockets and
  the event loop.
- Failures are **thrown**, so every call site either 502s the whole route or re-implements a
  try/catch; there is no "degraded but partial" result.

`new AbortController()` appears in five files; `Promise.all` fan-out appears in seven. This is the gap
the command closes.

## 2. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | Adopt the **pattern**, not the reference's product. | The reference proxies origin pools; Okkhor is a monolith. Only the command wrapper transfers. |
| D2 | Framework-free module under `src/modules/platform/resilience/`. | Mirrors the gateway module and ADR-001; no `next/server` in `domain/`/`application/`. |
| D3 | Wrap **remote** calls only: AI, email, SMS, HIBP, R2, payment providers. **Not** Postgres repositories. | DB resilience is pool sizing + statement timeouts + transactions — a different blast radius and a different tool. |
| D4 | Breaker + bulkhead state is **in-memory, per process**. No Redis. | ADR-005: Redis is cache/ephemeral only. A dead dependency is dead for every instance, and losing the state degrades rather than loses data. |
| D5 | **One** timeout helper replaces the five duplicated `AbortController` blocks; each dependency keeps its own configured timeout. | Removes copy-paste; preserves today's per-dependency values. |
| D6 | A failed command returns a **degraded result** (`{ ok: false, reason }`), not a throw. | Lets the caller decide (fail open, partial response, structured error) instead of every site re-implementing try/catch. |
| D7 | **No retries of non-idempotent calls** (payments, email, SMS). The breaker's job is to fail *fast*, not to replay. | Replaying a charge or a message is a correctness bug. |
| D8 | **No hedging by default.** | A duplicate call costs money (AI, payments) or sends twice (email/SMS). See §8. |

## 3. Reference → Okkhor mapping

| Reference | Okkhor |
|---|---|
| `originCommand.js` | `withResilience(policy, invoke)` |
| `circuitBreaker.js` | per-dependency breaker in `resilience/application/` |
| `bulkhead.js` | per-dependency semaphore |
| `hedge.js` | **non-goal** by default (§8) |
| `tokenBucket.js` | in-memory limiter — reusable at the edge if ever wanted (companion spec §4) |
| `x-edge-degraded` | a degraded flag the caller/aggregator can surface |

## 4. Module layout (`src/modules/platform/resilience/`)

```
src/modules/platform/resilience/
  domain/
    dependency-policy.ts   # DependencyPolicy, FailReason, CommandOutcome
  application/
    breaker.ts             # circuit-breaker state machine (in-memory)
    bulkhead.ts            # bounded-concurrency semaphore (in-memory)
    resilience.ts          # withResilience(policy, invoke) — composes the four behaviors
    policies.ts            # DEPENDENCY_POLICIES registry (env-sourced timeouts)
```

Adapters stay in their own modules; this module is imported by them, never the reverse.

## 5. Core types

```ts
// domain/dependency-policy.ts
export type FailReason = "timeout" | "circuit_open" | "bulkhead_full" | "rejected" | "transport";

export type CommandOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: FailReason; detail?: string };

export interface DependencyPolicy {
  readonly name: string;          // "openrouter" | "hibp" | "email" | ...
  readonly timeoutMs: number;
  readonly maxConcurrent: number; // bulkhead width
  readonly failureThreshold: number; // breaker: consecutive failures before open
  readonly cooldownMs: number;       // breaker: open → half-open
}

// application/resilience.ts
export async function withResilience<T>(
  policy: DependencyPolicy,
  invoke: (signal: AbortSignal) => Promise<T>,
): Promise<CommandOutcome<T>>;
```

## 6. Behavior

1. **Bulkhead** — if `maxConcurrent` calls for `policy.name` are already in flight, return
   `{ ok: false, reason: "bulkhead_full" }` immediately (no unbounded queue).
2. **Breaker** — if the breaker for `policy.name` is open, return `{ ok: false, reason: "circuit_open" }`
   without calling. After `cooldownMs`, a single half-open probe is allowed; success closes the
   breaker, failure re-opens it.
3. **Timeout** — `invoke` receives an `AbortSignal` cancelled at `timeoutMs`; an abort maps to
   `{ ok: false, reason: "timeout" }`.
4. **Result** — a thrown/rejected `invoke` maps to `transport`; a provider "rejected" outcome
   (non-2xx) is surfaced by the adapter as `rejected`. The breaker counts `timeout` + `transport` +
   `rejected` as failures.

Order: bulkhead admission → breaker check → timeout-wrapped invoke → breaker record.

## 7. Adoption — the plugin points

Each adapter keeps its current contract where it throws today (behavior-preserving) and wraps only its
remote call:

- **HIBP** — `withResilience(HIBP, fetchRange)`; `{ ok: false }` → the caller's existing fail-open
  decision is unchanged.
- **AI providers** — wrap the `fetch`; `{ ok: false }` maps to the existing `AI_SUMMARY_FAILED` /
  `AI_UNAVAILABLE` error, but *fast* (circuit open) rather than after a fresh timeout on every call.
- **Email / SMS** — wrap the gateway POST; the notification fan-out
  (`notifications/application/notification-service.ts`) already isolates and logs per channel, so a
  degraded result is a better fit than a throw.
- **R2** — wrap PUT/GET; storage degradation returns `{ ok: false }` so media paths fail with a
  structured error instead of an unhandled throw.
- **Payments** — wrap to fail *fast* on a dead provider (breaker), **never** to retry (D7). Fallback is
  a structured error to the user, never a silent degrade.

## 8. Non-goals

- No retries / replay of non-idempotent calls (payments, email, SMS) (D7).
- No hedging by default (D8); HIBP's range read is the only free, idempotent candidate if hedging is
  ever wanted.
- No repository / DB circuit breaking (D3).
- No distributed breaker state, no Redis (D4).
- No new dependency.
- No Edge-runtime use — this is the Node runtime; the companion edge spec's §4 constraint stands
  unchanged.

## 9. Files

| File | Change |
|---|---|
| `src/modules/platform/resilience/domain/dependency-policy.ts` | new — types |
| `src/modules/platform/resilience/application/breaker.ts` | new — breaker state machine |
| `src/modules/platform/resilience/application/bulkhead.ts` | new — semaphore |
| `src/modules/platform/resilience/application/resilience.ts` | new — `withResilience` |
| `src/modules/platform/resilience/application/policies.ts` | new — `DEPENDENCY_POLICIES` |
| the five remote adapters (§1) | edit — wrap the remote call; map `{ ok: false }` to the existing contract |
| `tests/unit/platform/resilience.test.ts` | new — breaker states, bulkhead bound, timeout mapping |

## 10. Verification

1. `npm run typecheck` — domain/application stay framework-free.
2. `npm run lint` — no new warnings.
3. `npm test` — the five adapters' existing tests stay green (contract preserved); new resilience unit
   tests cover open / half-open / close, bulkhead saturation, `timeout`, and `bulkhead_full`.
4. `npm run build` — the module bundles cleanly.

## 11. Risks

- **Contract drift on wrapping.** Each adapter must map `{ ok: false }` back to its current thrown error
  where callers expect a throw; the adapters' existing tests are the guard.
- **Breaker false-positives.** A threshold that trips on ordinary 4xx would take a healthy dependency
  down; only `timeout` / `transport` / `rejected` count, and only *remote* dependencies are wrapped.
- **In-memory state across instances.** Each instance has its own breaker; that is acceptable (a down
  dependency is down everywhere) but the open state is not coordinated — stated so no one assumes
  global agreement.
