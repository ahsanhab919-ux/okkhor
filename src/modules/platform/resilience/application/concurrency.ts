// src/modules/platform/resilience/application/concurrency.ts

/**
 * A **waiting** bounded-concurrency map (spec D4 — in-memory, per-process).
 *
 * This is deliberately *not* the `Bulkhead` in `./bulkhead.ts`. A bulkhead refuses the caller it
 * cannot admit (`tryAcquire` returns null) — correct for a request-serving dependency, where a
 * refusal degrades one request. A fan-out over a known recipient list must never refuse: a refusal
 * would silently drop a notification for a real member. So this helper **waits** for a slot instead,
 * capping only the number of concurrent calls in flight.
 *
 * Why it exists: the outbox handlers fan a single event out to every recipient (`notifyMember`, one
 * database write each). The original `Promise.all(recipients.map(...))` opened one write per
 * recipient with no cap, so a large broadcast could exhaust the connection pool. Here the work is
 * still unbounded in *total*, but bounded in *concurrency*.
 *
 * Results are returned in input order. A rejection propagates to the caller — the same contract as
 * `Promise.all`, so the outbox relay still sees a failure and retries the event (`app/outbox/relay.ts`).
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const size = Math.max(1, Math.floor(limit));
  const results: R[] = new Array<R>(items.length);
  let cursor = 0;

  const run = async (): Promise<void> => {
    for (;;) {
      const index = cursor;
      cursor += 1;

      if (index >= items.length) {
        return;
      }

      results[index] = await mapper(items[index], index);
    }
  };

  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));

  return results;
}

/** The fan-out width the outbox handlers use: enough to absorb a batch, small enough to spare the pool. */
export const NOTIFICATION_FANOUT_CONCURRENCY = 20;
