// @vitest-environment node
import { describe, expect, it } from "vitest";

import { mapWithConcurrency } from "@/src/modules/platform/resilience/application/concurrency";

/** A mapper that tracks its own in-flight count, so a test can assert the concurrency ceiling. */
function tracker() {
  let inFlight = 0;
  let peak = 0;

  return {
    get peak() {
      return peak;
    },
    async run<T, R>(value: T, work: () => R): Promise<R> {
      inFlight += 1;
      peak = Math.max(peak, inFlight);

      try {
        return await work();
      } finally {
        inFlight -= 1;
      }
    },
  };
}

describe("mapWithConcurrency", () => {
  it("never runs more than `limit` mappers at once", async () => {
    const probe = tracker();
    const items = Array.from({ length: 25 }, (_, index) => index);

    await mapWithConcurrency(items, 4, (item) => probe.run(item, async () => item));

    expect(probe.peak).toBe(4);
  });

  it("processes every item exactly once", async () => {
    const seen: number[] = [];
    const items = Array.from({ length: 30 }, (_, index) => index);

    await mapWithConcurrency(items, 3, async (item) => {
      seen.push(item);
    });

    expect(seen.sort((a, b) => a - b)).toEqual(items);
  });

  it("returns results in input order", async () => {
    const items = Array.from({ length: 12 }, (_, index) => index);

    const results = await mapWithConcurrency(items, 5, async (item) => {
      // The first items finish last, so an order-blind implementation would scramble them.
      await new Promise((resolve) => setTimeout(resolve, (items.length - item) % 3));

      return item * 2;
    });

    expect(results).toEqual(items.map((item) => item * 2));
  });

  it("treats a limit below 1 as serial", async () => {
    const probe = tracker();

    await mapWithConcurrency([1, 2, 3], 0, (item) => probe.run(item, async () => item));

    expect(probe.peak).toBe(1);
  });

  it("resolves an empty list without running the mapper", async () => {
    let calls = 0;

    const results = await mapWithConcurrency([], 8, async () => {
      calls += 1;
      return 0;
    });

    expect(results).toEqual([]);
    expect(calls).toBe(0);
  });

  it("propagates a mapper rejection to the caller", async () => {
    await expect(
      mapWithConcurrency([1, 2, 3, 4], 2, async (item) => {
        if (item === 3) {
          throw new Error("outbox write failed");
        }

        return item;
      }),
    ).rejects.toThrow("outbox write failed");
  });
});
