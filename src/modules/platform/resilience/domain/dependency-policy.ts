// src/modules/platform/resilience/domain/dependency-policy.ts

/** Why a wrapped remote call did not produce a value. */
export type FailReason =
  | "timeout"
  | "circuit_open"
  | "bulkhead_full"
  | "rejected"
  | "invalid"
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

/** Throw from a mapper when the provider answered but the payload is unusable (a domain failure). */
export class DependencyInvalid extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DependencyInvalid";
  }
}

/** The command rejects with this when the call outlives its policy timeout. */
export class DependencyTimeout extends Error {
  constructor(message = "Dependency call exceeded its timeout.") {
    super(message);
    this.name = "DependencyTimeout";
  }
}
