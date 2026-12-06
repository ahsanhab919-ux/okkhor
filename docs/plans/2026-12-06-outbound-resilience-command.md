# Plan: Outbound Resilience Command (Phase 1 — the primitive)

- **Date:** 2026-12-06
- **Design spec:** `docs/superpowers/specs/2026-12-06-outbound-resilience-command-design.md`
  (commit `4ed9118`, approved 2026-12-06)
- **Companion spec:** `docs/superpowers/specs/2026-12-06-zuul-edge-gateway-pipeline-design.md`
- **Branch:** `development`
- **Scope:** the framework-free resilience primitive under `src/modules/platform/resilience/` — the
  domain types (`DependencyPolicy`, `FailReason`, `CommandOutcome`, the two outcome markers), an
  in-memory circuit breaker, an in-memory bulkhead, the `withResilience(policy, invoke)` composer (which
  owns the timeout), and the `DEPENDENCY_POLICIES` registry. Four source files plus four focused test
  files.
- **Out of scope (Phase 2):** wrapping the five remote adapters (`password-breach-hibp.ts`,
  `openrouter-summary-provider.ts` + `gemini-summary-provider.ts`, `email-notification-channel.ts` +
  `sms-notification-channel.ts`, `r2-object-store.ts`, the payment providers). Each adoption edits an
  adapter *and* its existing test, which would break this plan's file-disjoint task boundaries and blow
  the ≤5-minute task budget. Adoption is one task per adapter in a follow-up plan; Phase 1 changes no
  adapter, so every existing adapter test stays green by construction.
- **Also out of scope:** any Edge-runtime use (this is the Node runtime; the companion edge spec's §4
  constraint stands), Redis-backed / distributed breaker state (spec D4), retries of non-idempotent
  calls (D7), hedging (D8), and repository / DB circuit breaking (D3).

## Deviations & clarifications from the spec (recorded)

- **Four focused test files, not one.** The spec §9 names a single `tests/unit/platform/resilience.test.ts`.
  The plan splits the tests one-per-unit (`resilience-policies`, `resilience-breaker`,
  `resilience-bulkhead`, `resilience`) so each task owns a disjoint test file and can run in parallel.
  No production file is affected.
- **The timeout is owned by `withResilience`, not by each adapter.** The spec §5 lists the timeout helper
  inside the module; the plan puts `withTimeout` as a module-local function of `resilience.ts` (spec D5,
  "one timeout helper"). The racing implementation rejects even when the wrapped `invoke` ignores its
  `AbortSignal`, so the timeout is a hard bound rather than a cooperative hint.
- **`breaker.ts` and `bulkhead.ts` take their own config shapes, not `DependencyPolicy`.** A
  `DependencyPolicy` structurally satisfies `BreakerConfig` (`failureThreshold`, `cooldownMs`) and the
  `maxConcurrent` number, so these two units do not import the domain module at all. That is what makes
  Tasks 2 and 3 independent of Task 1 and of each other.
- **`rejected` is signalled by a thrown marker.** The spec §6.4 says a non-2xx provider response is
  "surfaced by the adapter as `rejected`". The plan provides `DependencyRejected` in the domain module;
  an adapter throws it on a non-2xx. `withResilience` maps it (and `DependencyTimeout`, and any
  `AbortError`) to the reason, and everything else to `transport`.
- **Policies reuse the adapters' existing timeout env vars.** `AI_SUMMARY_TIMEOUT_MS`,
  `NOTIFICATION_EMAIL_TIMEOUT_MS`, and `NOTIFICATION_SMS_TIMEOUT_MS` already drive the adapters today
  (`summarization-config.ts`, `email-notification-channel.ts`, `sms-notification-channel.ts`); the
  registry reads the same names so adopting the command never changes a healthy call's budget (spec D5).
  `HIBP_TIMEOUT_MS`, `R2_TIMEOUT_MS`, and `PAYMENT_TIMEOUT_MS` are added as new, optional overrides with
  the adapters' current values as defaults.

## Global constraints

1. **Framework-free.** `domain/` and `application/` import no `next/*`, no `next/server`, no React
   (ADR-001). The module imports only from within itself.
2. **No new dependency.** Pure TypeScript over `AbortController`, `setTimeout`, `Map` (spec §8).
3. **In-memory state only.** The breaker and bulkhead registries are module-level `Map`s with explicit
   `reset*` functions for tests; no Redis (ADR-005, spec D4).
4. **Behaviour-preserving for adapters.** Phase 1 wraps nothing, so no adapter or adapter test changes.
5. **The full four-gate suite runs once.** Tasks give the *focused* command (`npx vitest run <file>`);
   the whole-tree gate (`typecheck`, `lint`, `test`, `build`) is Task 5.
6. **Commit after every task.** Conventional Commits; stage only that task's files.

## Decomposition (draft)

| # | Title | Owner | Files (created) | Test file (created) | Depends on |
|---|-------|-------|-----------------|---------------------|-----------|
| 1 | Domain types + policy registry | `code-implementer` | `src/modules/platform/resilience/domain/dependency-policy.ts`, `src/modules/platform/resilience/application/policies.ts` | `tests/unit/platform/resilience-policies.test.ts` | — |
| 2 | Circuit breaker | `code-implementer` | `src/modules/platform/resilience/application/breaker.ts` | `tests/unit/platform/resilience-breaker.test.ts` | — |
| 3 | Bulkhead semaphore | `code-implementer` | `src/modules/platform/resilience/application/bulkhead.ts` | `tests/unit/platform/resilience-bulkhead.test.ts` | — |
| 4 | `withResilience` composer | `code-implementer` | `src/modules/platform/resilience/application/resilience.ts` | `tests/unit/platform/resilience.test.ts` | 1, 2, 3 |
| 5 | Final verification gate | `code-implementer` | — | — | 1, 2, 3, 4 |

No file appears in two tasks. Tasks 1, 2, and 3 are file-disjoint and independently runnable in parallel;
Task 4 composes them; Task 5 gates the whole.

## Files (whole-plan)

- Create:
  - `src/modules/platform/resilience/domain/dependency-policy.ts`
  - `src/modules/platform/resilience/application/policies.ts`
  - `src/modules/platform/resilience/application/breaker.ts`
  - `src/modules/platform/resilience/application/bulkhead.ts`
  - `src/modules/platform/resilience/application/resilience.ts`
- Modify: none
- Test:
  - `tests/unit/platform/resilience-policies.test.ts`
  - `tests/unit/platform/resilience-breaker.test.ts`
  - `tests/unit/platform/resilience-bulkhead.test.ts`
  - `tests/unit/platform/resilience.test.ts`

---

## Task 1 — Domain types + policy registry

Owner: `code-implementer`. Estimated: 5 min.

### Files

- Create: `src/modules/platform/resilience/domain/dependency-policy.ts`, `src/modules/platform/resilience/application/policies.ts`
- Modify: none
- Test: `tests/unit/platform/resilience-policies.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/platform/resilience-policies.test.ts`

```ts
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("DEPENDENCY_POLICIES", () => {
  it("reuses the email adapter's historical 10s default", async () => {
    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    expect(DEPENDENCY_POLICIES.email.timeoutMs).toBe(10_000);
  });

  it("reads a timeout override from the adapter's environment variable", async () => {
    vi.stubEnv("NOTIFICATION_EMAIL_TIMEOUT_MS", "999");

    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    expect(DEPENDENCY_POLICIES.email.timeoutMs).toBe(999);
  });

  it("keeps the default when the override is not a positive number", async () => {
    vi.stubEnv("NOTIFICATION_EMAIL_TIMEOUT_MS", "0");

    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    expect(DEPENDENCY_POLICIES.email.timeoutMs).toBe(10_000);
  });

  it("gives every wrapped dependency a positive timeout and concurrency width", async () => {
    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    const policies = Object.values(DEPENDENCY_POLICIES);

    expect(policies).toHaveLength(7);

    for (const policy of policies) {
      expect(policy.timeoutMs).toBeGreaterThan(0);
      expect(policy.maxConcurrent).toBeGreaterThan(0);
      expect(policy.failureThreshold).toBeGreaterThan(0);
      expect(policy.cooldownMs).toBeGreaterThan(0);
    }
  });
});
```

Why: it pins the registry's contract — one entry per wrapped dependency, timeouts sourced from the
adapters' existing env vars, and a positive bound on every field.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/platform/resilience-policies.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/platform/resilience/application/policies" from "tests/unit/platform/resilience-policies.test.ts". Does the file exist?
```

The suite fails because the module does not exist yet.

### Step 3 — Implement

Files:
- Create: `src/modules/platform/resilience/domain/dependency-policy.ts`
- Create: `src/modules/platform/resilience/application/policies.ts`

```ts
// src/modules/platform/resilience/domain/dependency-policy.ts

/** Why a wrapped remote call did not produce a value. */
export type FailReason =
  | "timeout"
  | "circuit_open"
  | "bulkhead_full"
  | "rejected"
  | "transport";

/** The degraded-or-success result a resilient command returns instead of throwing. */
export type CommandOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: FailReason; detail?: string };

/** One dependency's resilience budget. */
export interface DependencyPolicy {
  readonly name: string;
  readonly timeoutMs: number;
  readonly maxConcurrent: number;
  readonly failureThreshold: number;
  readonly cooldownMs: number;
}

/** Throw from an adapter when a provider answers with a non-2xx status. */
export class DependencyRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DependencyRejected";
  }
}

/** The command rejects with this when the call outlives its policy timeout. */
export class DependencyTimeout extends Error {
  constructor(message = "Dependency call exceeded its timeout.") {
    super(message);
    this.name = "DependencyTimeout";
  }
}
```

```ts
// src/modules/platform/resilience/application/policies.ts
import type { DependencyPolicy } from "../domain/dependency-policy";

/** Reads a positive integer timeout from the environment, keeping the fallback otherwise. */
function timeoutFromEnv(envName: string, fallbackMs: number): number {
  const raw = Number.parseInt(process.env[envName] ?? "", 10);

  return Number.isFinite(raw) && raw > 0 ? raw : fallbackMs;
}

/**
 * Per-dependency resilience policies (spec §4). Timeouts reuse the environment variables the adapters
 * already honour (AI_SUMMARY_TIMEOUT_MS, NOTIFICATION_EMAIL_TIMEOUT_MS, NOTIFICATION_SMS_TIMEOUT_MS)
 * so adopting the command never stretches a healthy call's budget (spec D5).
 */
export const DEPENDENCY_POLICIES = {
  openrouter: {
    name: "openrouter",
    timeoutMs: timeoutFromEnv("AI_SUMMARY_TIMEOUT_MS", 15_000),
    maxConcurrent: 8,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  gemini: {
    name: "gemini",
    timeoutMs: timeoutFromEnv("AI_SUMMARY_TIMEOUT_MS", 15_000),
    maxConcurrent: 8,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  email: {
    name: "email",
    timeoutMs: timeoutFromEnv("NOTIFICATION_EMAIL_TIMEOUT_MS", 10_000),
    maxConcurrent: 4,
    failureThreshold: 3,
    cooldownMs: 60_000,
  },
  sms: {
    name: "sms",
    timeoutMs: timeoutFromEnv("NOTIFICATION_SMS_TIMEOUT_MS", 10_000),
    maxConcurrent: 4,
    failureThreshold: 3,
    cooldownMs: 60_000,
  },
  hibp: {
    name: "hibp",
    timeoutMs: timeoutFromEnv("HIBP_TIMEOUT_MS", 2_500),
    maxConcurrent: 16,
    failureThreshold: 5,
    cooldownMs: 60_000,
  },
  r2: {
    name: "r2",
    timeoutMs: timeoutFromEnv("R2_TIMEOUT_MS", 15_000),
    maxConcurrent: 8,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  payments: {
    name: "payments",
    timeoutMs: timeoutFromEnv("PAYMENT_TIMEOUT_MS", 15_000),
    maxConcurrent: 4,
    failureThreshold: 3,
    cooldownMs: 60_000,
  },
} as const satisfies Record<string, DependencyPolicy>;
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/platform/resilience-policies.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/platform/resilience-policies.test.ts (4 tests) 8ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

### Step 5 — Commit

Message:

```
feat(platform): add resilience policy types and registry
```

Files staged: `src/modules/platform/resilience/domain/dependency-policy.ts`,
`src/modules/platform/resilience/application/policies.ts`,
`tests/unit/platform/resilience-policies.test.ts`

---

## Task 2 — Circuit breaker

Owner: `code-implementer`. Estimated: 5 min.

### Files

- Create: `src/modules/platform/resilience/application/breaker.ts`
- Modify: none
- Test: `tests/unit/platform/resilience-breaker.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/platform/resilience-breaker.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import { CircuitBreaker } from "@/src/modules/platform/resilience/application/breaker";

describe("CircuitBreaker", () => {
  it("stays closed while failures remain below the threshold", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.record(false, 0);

    expect(breaker.state()).toBe("closed");
    expect(breaker.allow(0)).toBe(true);
  });

  it("opens after the configured number of consecutive failures", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.record(false, 0);

    expect(breaker.state()).toBe("open");
  });

  it("refuses calls while open and before the cooldown elapses", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);

    expect(breaker.allow(500)).toBe(false);
  });

  it("admits exactly one half-open probe after the cooldown", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);

    expect(breaker.allow(1_000)).toBe(true);
    expect(breaker.state()).toBe("half-open");
    expect(breaker.allow(1_000)).toBe(false);
  });

  it("closes again when the half-open probe succeeds", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.allow(1_000);
    breaker.record(true, 1_001);

    expect(breaker.state()).toBe("closed");
    expect(breaker.allow(1_002)).toBe(true);
  });

  it("re-opens when the half-open probe fails", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.allow(1_000);
    breaker.record(false, 1_001);

    expect(breaker.state()).toBe("open");
    expect(breaker.allow(1_500)).toBe(false);
  });
});
```

Why: it exercises every transition of the closed → open → half-open → (closed | open) state machine
with a deterministic injected clock.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/platform/resilience-breaker.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/platform/resilience/application/breaker" from "tests/unit/platform/resilience-breaker.test.ts". Does the file exist?
```

### Step 3 — Implement

Files:
- Create: `src/modules/platform/resilience/application/breaker.ts`

```ts
// src/modules/platform/resilience/application/breaker.ts

export type BreakerState = "closed" | "open" | "half-open";

export interface BreakerConfig {
  /** Consecutive failures that trip a closed breaker open. */
  readonly failureThreshold: number;
  /** How long an open breaker waits before admitting one half-open probe. */
  readonly cooldownMs: number;
}

/**
 * A per-dependency circuit breaker. In-memory and per-process (spec D4): a dead dependency is dead for
 * every instance, and losing the state degrades rather than loses data.
 *
 *   closed --(failureThreshold consecutive failures)--> open
 *   open   --(cooldown elapses, next allow)-----------> half-open (one probe)
 *   half-open --(probe success)------------------------> closed
 *   half-open --(probe failure)------------------------> open
 */
export class CircuitBreaker {
  private stateValue: BreakerState = "closed";
  private consecutiveFailures = 0;
  private openedAt = 0;
  private probeInFlight = false;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(config: BreakerConfig) {
    this.failureThreshold = config.failureThreshold;
    this.cooldownMs = config.cooldownMs;
  }

  state(): BreakerState {
    return this.stateValue;
  }

  /** True when a call may proceed. Promotes an open breaker to half-open once the cooldown elapses. */
  allow(now: number = Date.now()): boolean {
    if (this.stateValue === "closed") {
      return true;
    }

    if (this.stateValue === "open") {
      if (now - this.openedAt >= this.cooldownMs) {
        this.stateValue = "half-open";
        this.probeInFlight = true;
        return true;
      }

      return false;
    }

    if (this.probeInFlight) {
      return false;
    }

    this.probeInFlight = true;
    return true;
  }

  /** Records the outcome of an admitted call and updates the state machine. */
  record(success: boolean, now: number = Date.now()): void {
    if (success) {
      this.stateValue = "closed";
      this.consecutiveFailures = 0;
      this.probeInFlight = false;
      return;
    }

    this.probeInFlight = false;

    if (this.stateValue === "half-open") {
      this.stateValue = "open";
      this.openedAt = now;
      return;
    }

    this.consecutiveFailures += 1;

    if (this.consecutiveFailures >= this.failureThreshold) {
      this.stateValue = "open";
      this.openedAt = now;
    }
  }
}

const registry = new Map<string, CircuitBreaker>();

/** Returns the process-wide breaker for a dependency, creating it on first use. */
export function getBreaker(name: string, config: BreakerConfig): CircuitBreaker {
  const existing = registry.get(name);

  if (existing) {
    return existing;
  }

  const created = new CircuitBreaker(config);
  registry.set(name, created);
  return created;
}

/** Test seam: drops every registered breaker. */
export function resetBreakers(): void {
  registry.clear();
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/platform/resilience-breaker.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/platform/resilience-breaker.test.ts (6 tests) 6ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### Step 5 — Commit

Message:

```
feat(platform): add in-memory circuit breaker
```

Files staged: `src/modules/platform/resilience/application/breaker.ts`,
`tests/unit/platform/resilience-breaker.test.ts`

---

## Task 3 — Bulkhead semaphore

Owner: `code-implementer`. Estimated: 3 min.

### Files

- Create: `src/modules/platform/resilience/application/bulkhead.ts`
- Modify: none
- Test: `tests/unit/platform/resilience-bulkhead.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/platform/resilience-bulkhead.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import { Bulkhead } from "@/src/modules/platform/resilience/application/bulkhead";

describe("Bulkhead", () => {
  it("admits up to maxConcurrent callers", () => {
    const bulkhead = new Bulkhead(2);

    const first = bulkhead.tryAcquire();
    const second = bulkhead.tryAcquire();

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(bulkhead.active()).toBe(2);
  });

  it("refuses the caller that would exceed the bound", () => {
    const bulkhead = new Bulkhead(1);

    bulkhead.tryAcquire();

    expect(bulkhead.tryAcquire()).toBeNull();
  });

  it("frees a slot when a caller releases", () => {
    const bulkhead = new Bulkhead(1);

    const release = bulkhead.tryAcquire();
    release?.();

    expect(bulkhead.active()).toBe(0);
    expect(bulkhead.tryAcquire()).not.toBeNull();
  });

  it("ignores a repeated release", () => {
    const bulkhead = new Bulkhead(1);

    const release = bulkhead.tryAcquire();
    release?.();
    release?.();

    expect(bulkhead.active()).toBe(0);
  });
});
```

Why: it proves the semaphore bounds concurrency and that a slot is returned exactly once.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/platform/resilience-bulkhead.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/platform/resilience/application/bulkhead" from "tests/unit/platform/resilience-bulkhead.test.ts". Does the file exist?
```

### Step 3 — Implement

Files:
- Create: `src/modules/platform/resilience/application/bulkhead.ts`

```ts
// src/modules/platform/resilience/application/bulkhead.ts

/**
 * A bounded-concurrency semaphore (the bulkhead pattern). In-memory and per-process (spec D4). There is
 * no unbounded queue: a caller that cannot be admitted is refused immediately with `bulkhead_full`, so a
 * slow dependency cannot exhaust sockets or the event loop.
 */
export class Bulkhead {
  private inFlight = 0;
  private readonly maxConcurrent: number;

  constructor(maxConcurrent: number) {
    this.maxConcurrent = maxConcurrent;
  }

  /** Returns a one-shot release function when admitted, or null when the bulkhead is full. */
  tryAcquire(): (() => void) | null {
    if (this.inFlight >= this.maxConcurrent) {
      return null;
    }

    this.inFlight += 1;
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      this.inFlight -= 1;
    };
  }

  /** Current number of admitted, not-yet-released callers. */
  active(): number {
    return this.inFlight;
  }
}

const registry = new Map<string, Bulkhead>();

/** Returns the process-wide bulkhead for a dependency, creating it on first use. */
export function getBulkhead(name: string, maxConcurrent: number): Bulkhead {
  const existing = registry.get(name);

  if (existing) {
    return existing;
  }

  const created = new Bulkhead(maxConcurrent);
  registry.set(name, created);
  return created;
}

/** Test seam: drops every registered bulkhead. */
export function resetBulkheads(): void {
  registry.clear();
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/platform/resilience-bulkhead.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/platform/resilience-bulkhead.test.ts (4 tests) 4ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

### Step 5 — Commit

Message:

```
feat(platform): add in-memory bulkhead semaphore
```

Files staged: `src/modules/platform/resilience/application/bulkhead.ts`,
`tests/unit/platform/resilience-bulkhead.test.ts`

---

## Task 4 — `withResilience` composer

Owner: `code-implementer`. Estimated: 5 min. Depends on Tasks 1, 2, 3.

### Files

- Create: `src/modules/platform/resilience/application/resilience.ts`
- Modify: none
- Test: `tests/unit/platform/resilience.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/platform/resilience.test.ts`

```ts
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";

const POLICY = {
  name: "test-dep",
  timeoutMs: 50,
  maxConcurrent: 1,
  failureThreshold: 1,
  cooldownMs: 10_000,
} as const;

afterEach(() => {
  resetBreakers();
  resetBulkheads();
  vi.useRealTimers();
});

describe("withResilience", () => {
  it("returns the value when the wrapped call succeeds", async () => {
    const outcome = await withResilience(POLICY, async () => "pong");

    expect(outcome).toEqual({ ok: true, value: "pong" });
  });

  it("maps a call that outlives the timeout to a timeout outcome", async () => {
    vi.useFakeTimers();

    const pending = withResilience(POLICY, () => new Promise<string>(() => {}));
    await vi.advanceTimersByTimeAsync(POLICY.timeoutMs + 1);

    await expect(pending).resolves.toMatchObject({ ok: false, reason: "timeout" });
  });

  it("maps a thrown DependencyRejected to the rejected reason", async () => {
    const outcome = await withResilience(POLICY, async () => {
      throw new DependencyRejected("provider answered 503");
    });

    expect(outcome).toMatchObject({ ok: false, reason: "rejected" });
  });

  it("maps any other throw to transport", async () => {
    const outcome = await withResilience(POLICY, async () => {
      throw new Error("socket hang up");
    });

    expect(outcome).toMatchObject({ ok: false, reason: "transport" });
  });

  it("fails fast with circuit_open once the breaker has tripped", async () => {
    const tripped = await withResilience(POLICY, async () => {
      throw new Error("boom");
    });

    expect(tripped).toMatchObject({ ok: false, reason: "transport" });

    const invoke = vi.fn(async () => "unreachable");
    const refused = await withResilience(POLICY, invoke);

    expect(refused).toEqual({ ok: false, reason: "circuit_open" });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("refuses the call that would exceed the bulkhead", async () => {
    const slow = {
      name: "test-dep",
      timeoutMs: 60_000,
      maxConcurrent: 1,
      failureThreshold: 1,
      cooldownMs: 10_000,
    } as const;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const held = withResilience(slow, async () => {
      await gate;
      return "held";
    });

    const refused = await withResilience(slow, async () => "second");
    expect(refused).toEqual({ ok: false, reason: "bulkhead_full" });

    release();
    await expect(held).resolves.toEqual({ ok: true, value: "held" });
  });
});
```

Why: it proves the composition order (bulkhead admission → breaker check → timeout-wrapped call →
breaker record) and each `FailReason` mapping.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/platform/resilience.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/platform/resilience/application/resilience" from "tests/unit/platform/resilience.test.ts". Does the file exist?
```

### Step 3 — Implement

Files:
- Create: `src/modules/platform/resilience/application/resilience.ts`

```ts
// src/modules/platform/resilience/application/resilience.ts
import {
  DependencyRejected,
  DependencyTimeout,
  type CommandOutcome,
  type DependencyPolicy,
  type FailReason,
} from "../domain/dependency-policy";
import { getBreaker } from "./breaker";
import { getBulkhead } from "./bulkhead";

/** Maps a rejection to its reason: the two markers, an abort, or an unclassified transport failure. */
function toFailReason(error: unknown): FailReason {
  if (error instanceof DependencyRejected) {
    return "rejected";
  }

  if (error instanceof DependencyTimeout) {
    return "timeout";
  }

  if (error instanceof Error && error.name === "AbortError") {
    return "timeout";
  }

  return "transport";
}

/**
 * Runs `invoke` under a hard timeout. The promise settles as soon as either the call resolves/rejects or
 * the timer fires — the timeout does not depend on `invoke` honouring the AbortSignal.
 */
function withTimeout<T>(
  timeoutMs: number,
  invoke: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new DependencyTimeout());
    }, timeoutMs);

    invoke(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Wraps one remote call in the resilience command (spec §6). Order: bulkhead admission → breaker check →
 * timeout-wrapped invoke → breaker record. A failure is returned as a degraded outcome, never thrown
 * (spec D6), so callers decide whether to fail open, return a partial response, or surface a structured
 * error.
 */
export async function withResilience<T>(
  policy: DependencyPolicy,
  invoke: (signal: AbortSignal) => Promise<T>,
): Promise<CommandOutcome<T>> {
  const bulkhead = getBulkhead(policy.name, policy.maxConcurrent);
  const release = bulkhead.tryAcquire();

  if (!release) {
    return { ok: false, reason: "bulkhead_full" };
  }

  const breaker = getBreaker(policy.name, policy);

  if (!breaker.allow()) {
    release();
    return { ok: false, reason: "circuit_open" };
  }

  try {
    const value = await withTimeout(policy.timeoutMs, invoke);
    breaker.record(true);
    return { ok: true, value };
  } catch (error) {
    const reason = toFailReason(error);
    breaker.record(false);
    return {
      ok: false,
      reason,
      detail: error instanceof Error ? error.message : String(error),
    };
  } finally {
    release();
  }
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/platform/resilience.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/platform/resilience.test.ts (6 tests) 11ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### Step 5 — Commit

Message:

```
feat(platform): add withResilience command composer
```

Files staged: `src/modules/platform/resilience/application/resilience.ts`,
`tests/unit/platform/resilience.test.ts`

### Amendment E7 (folded from the unified plan) — typed failures, so only real outages trip the breaker

The breaker must not open on a *domain* error (a validation failure, a malformed payload) — only on a
genuine outage (`timeout` / `transport`). Make the failure **typed** and record a breaker failure only
for those two reasons.

1. Extend the domain module (`domain/dependency-policy.ts`) — add the reason and the marker:

```ts
export type FailReason =
  | "timeout"
  | "circuit_open"
  | "bulkhead_full"
  | "rejected"
  | "invalid"
  | "transport";

/** Throw from a mapper when the provider answered but the payload is unusable (a domain failure). */
export class DependencyInvalid extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DependencyInvalid";
  }
}
```

2. In `resilience.ts`, map the marker and gate the breaker record:

```ts
function toFailReason(error: unknown): FailReason {
  if (error instanceof DependencyRejected) return "rejected";
  if (error instanceof DependencyInvalid) return "invalid";
  if (error instanceof DependencyTimeout) return "timeout";
  if (error instanceof Error && error.name === "AbortError") return "timeout";

  return "transport";
}
```

```ts
  } catch (error) {
    const reason = toFailReason(error);

    // Only a real outage may open the breaker; a domain/validation failure must not (spec §11).
    if (reason === "timeout" || reason === "transport") {
      breaker.record(false);
    }

    return {
      ok: false,
      reason,
      detail: error instanceof Error ? error.message : String(error),
    };
  } finally {
    release();
  }
```

3. Add this test to `tests/unit/platform/resilience.test.ts` (import `DependencyInvalid` alongside
   `DependencyRejected`):

```ts
  it("does not open the breaker on a typed domain error", async () => {
    const first = await withResilience(POLICY, async () => {
      throw new DependencyInvalid("provider payload was unusable");
    });

    expect(first).toMatchObject({ ok: false, reason: "invalid" });

    const invoke = vi.fn(async () => "ok");
    await expect(withResilience(POLICY, invoke)).resolves.toEqual({ ok: true, value: "ok" });
    expect(invoke).toHaveBeenCalled();
  });
```

Because `POLICY.failureThreshold` is `1`, this test fails if `invalid` is (incorrectly) counted: the
second call would return `{ ok: false, reason: "circuit_open" }` and `invoke` would never run.

---

## Task 5 — Final verification gate

Owner: `code-implementer`. Estimated: 5 min. Depends on Tasks 1, 2, 3, 4.

### Files

- Create: none
- Modify: none
- Test: none (runs the whole tree)

### Step 1 — Confirm the gap

The four focused suites are green; the whole-tree gate has not run since the module landed.

### Step 2 — Run the focused suites together

Command: `npx vitest run tests/unit/platform`

Expected output:

```
 Test Files  4 passed (4)
      Tests  20 passed (20)
```

### Step 3 — Run the four gates

The shell is PowerShell 5, which has no `&&`; run the commands separately (or chain with `;`):

```
npm run typecheck
npm run lint
npm test
npm run build
```

- `typecheck` — clean; `domain/` and `application/` import no `next/*`.
- `lint` — no new warnings.
- `test` — every existing suite stays green (no adapter changed) plus the four new suites.
- `build` — the module bundles into the server build cleanly.

### Step 4 — Verify pass

Expected: all four commands exit 0; `npm test` reports the four new files among the passing suites and
zero failures.

### Step 5 — Commit

Message:

```
chore(platform): verify outbound resilience command against the four gates
```

Files staged: none (nothing changed) — if a gate surfaced a fix, stage only the corrected file(s) from
this task and keep the message scoped to that fix.

---

## Verification

1. `npm run typecheck` — the module stays framework-free (ADR-001).
2. `npm run lint` — no new warnings.
3. `npm test` — four new suites (20 tests) pass; all pre-existing suites stay green because no adapter
   changed.
4. `npm run build` — the module bundles cleanly.

## Risks

- **Breaker false-positives.** Only `timeout` / `transport` / `rejected` count as failures (spec §11);
  ordinary 4xx responses must be mapped to a *successful* outcome by the adapter, not to `rejected`,
  once Phase 2 wraps them. Phase 1 changes no adapter, so this is a Phase 2 guard.
- **In-memory state across instances.** Each process owns its breaker and bulkhead; the open state is
  not coordinated. Accepted (spec §11) — a down dependency is down everywhere, and per-process
  isolation is the ADR-005-compliant choice.
- **The timeout is now the effective bound.** With `withResilience` owning the timeout, an adopted
  adapter's own `AbortController` becomes redundant; Phase 2 must remove it rather than leave two racing
  timers. Phase 1 does not touch adapters.
