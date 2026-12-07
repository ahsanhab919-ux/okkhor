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
