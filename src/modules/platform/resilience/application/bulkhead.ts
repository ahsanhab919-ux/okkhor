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
