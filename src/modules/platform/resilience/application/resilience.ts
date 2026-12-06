// src/modules/platform/resilience/application/resilience.ts
import {
  DependencyInvalid,
  DependencyRejected,
  DependencyTimeout,
  type CommandOutcome,
  type DependencyPolicy,
  type FailReason,
} from "../domain/dependency-policy";
import { getBreaker } from "./breaker";
import { getBulkhead } from "./bulkhead";

/** Maps a rejection to its reason: the markers, an abort, or an unclassified transport failure. */
function toFailReason(error: unknown): FailReason {
  if (error instanceof DependencyRejected) return "rejected";
  if (error instanceof DependencyInvalid) return "invalid";
  if (error instanceof DependencyTimeout) return "timeout";
  if (error instanceof Error && error.name === "AbortError") return "timeout";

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
}
