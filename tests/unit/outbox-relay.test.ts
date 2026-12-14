import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { runOutboxRelayOnce } from "@/app/outbox/relay";
import { renderMetrics, resetMetricsForTesting } from "@/src/modules/platform/infrastructure/metrics";
import {
  type ClaimedOutboxEvent,
  computeOutboxBackoffMs,
} from "@/src/modules/platform/infrastructure/outbox";

/**
 * A pool double that records the SQL it received and returns a fixed claim batch. `transitionRowCount`
 * is what a terminal write reports: 1 when the claim token still matched, 0 when it was stale.
 */
function fakePool(claimed: ClaimedOutboxEvent[], transitionRowCount = 1) {
  const queries: string[] = [];
  const params: unknown[][] = [];

  return {
    queries,
    params,
    query: async (sql: string, values: unknown[] = []): Promise<{ rows: unknown[]; rowCount: number }> => {
      queries.push(sql.trim());
      params.push(values);

      if (sql.includes("WITH claimed AS")) {
        return { rows: claimed, rowCount: claimed.length };
      }

      return { rows: [], rowCount: transitionRowCount };
    },
  };
}

const TYPE = "community.reply_posted";

function claimedEvent(overrides: Partial<ClaimedOutboxEvent> = {}): ClaimedOutboxEvent {
  return {
    id: "evt-1",
    type: TYPE,
    payload: {},
    attempts: 1,
    claimToken: "2026-12-07 00:00:00+00",
    ...overrides,
  };
}

async function run(
  claimed: ClaimedOutboxEvent[],
  handlers: Record<string, (payload: unknown) => Promise<void>>,
  overrides: Partial<Parameters<typeof runOutboxRelayOnce>[0]> = {},
) {
  const pool = fakePool(claimed);
  const summary = await runOutboxRelayOnce({
    handlers,
    pool: pool as unknown as Pool,
    now: () => new Date("2026-12-07T00:00:00.000Z"),
    ...overrides,
  });

  return { pool, summary };
}

describe("computeOutboxBackoffMs", () => {
  it("grows exponentially from 5s and caps at 15 minutes", () => {
    expect(computeOutboxBackoffMs(1, () => 0)).toBe(5_000);
    expect(computeOutboxBackoffMs(2, () => 0)).toBe(10_000);
    expect(computeOutboxBackoffMs(3, () => 0)).toBe(20_000);
    expect(computeOutboxBackoffMs(50, () => 0)).toBe(900_000);
  });

  it("adds up to one second of jitter", () => {
    expect(computeOutboxBackoffMs(1, () => 0.999)).toBe(5_999);
  });
});

describe("runOutboxRelayOnce", () => {
  afterEach(() => resetMetricsForTesting());

  it("publishes an event whose handler resolves", async () => {
    const handler = vi.fn(async () => {});
    const { pool, summary } = await run([claimedEvent()], { [TYPE]: handler });

    expect(summary).toEqual({ claimed: 1, published: 1, retried: 0, failed: 0 });
    expect(handler).toHaveBeenCalledWith({});
    expect(pool.queries.some((sql) => sql.includes("status = 'published'"))).toBe(true);
  });

  it("retries a transient handler failure with a backoff", async () => {
    const handler = vi.fn(async () => {
      throw new Error("network");
    });
    const { pool, summary } = await run([claimedEvent({ attempts: 2 })], { [TYPE]: handler });

    expect(summary).toEqual({ claimed: 1, published: 0, retried: 1, failed: 0 });
    expect(pool.queries.some((sql) => sql.includes("status = 'pending'"))).toBe(true);
  });

  it("dead-letters once the attempt budget is spent", async () => {
    const handler = vi.fn(async () => {
      throw new Error("still failing");
    });
    const { summary } = await run([claimedEvent({ attempts: 8 })], { [TYPE]: handler }, {
      maxAttempts: 8,
    });

    expect(summary).toEqual({ claimed: 1, published: 0, retried: 0, failed: 1 });
  });

  it("dead-letters a payload that fails schema validation, without retrying", async () => {
    const handler = vi.fn(async () => {
      throw new ZodError([]);
    });
    const { summary } = await run([claimedEvent({ attempts: 1 })], { [TYPE]: handler });

    expect(summary).toEqual({ claimed: 1, published: 0, retried: 0, failed: 1 });
  });

  it("dead-letters an event with no registered handler", async () => {
    const { summary } = await run([claimedEvent({ type: "unknown.type" })], {});

    expect(summary).toEqual({ claimed: 1, published: 0, retried: 0, failed: 1 });
  });

  it("records a per-outcome counter and the batch-size gauge", async () => {
    await run([claimedEvent()], { [TYPE]: async () => {} });

    const { counters, gauges } = renderMetrics();

    expect(counters).toContainEqual({
      name: "outbox.events",
      labels: { outcome: "published" },
      value: 1,
    });
    expect(gauges).toContainEqual({ name: "outbox.batch_size", labels: {}, value: 1 });
  });

  it("drops a stale claim whose terminal write no longer matches", async () => {
    // The claim token was superseded: the row was reclaimed by another worker, so its terminal
    // write matched zero rows and the outcome must not be counted (`P1`).
    const pool = fakePool([claimedEvent()], 0);
    const summary = await runOutboxRelayOnce({
      handlers: { [TYPE]: async () => {} },
      pool: pool as unknown as Pool,
      now: () => new Date("2026-12-07T00:00:00.000Z"),
    });

    expect(summary).toEqual({ claimed: 1, published: 0, retried: 0, failed: 0 });

    const { counters } = renderMetrics();
    expect(counters).toContainEqual({ name: "outbox.stale_claims", labels: {}, value: 1 });
  });

  it("bounds the persisted last_error so a huge message cannot bloat the row", async () => {
    // `outbox_events.last_error` is unbounded text; the relay must cap what it writes (audit F-4).
    const handler = vi.fn(async () => {
      throw new Error("x".repeat(50_000));
    });
    const { pool, summary } = await run([claimedEvent({ attempts: 8 })], { [TYPE]: handler }, {
      maxAttempts: 8,
    });

    expect(summary).toEqual({ claimed: 1, published: 0, retried: 0, failed: 1 });

    // The dead-letter write's third parameter is `lastError` (id, claimToken, lastError).
    const deadLetterIndex = pool.queries.findIndex((sql) => sql.includes("status = 'failed'"));
    const lastError = pool.params[deadLetterIndex]?.[2] as string;

    expect(lastError.length).toBe(2_001);
    expect(lastError.endsWith("…")).toBe(true);
  });

  it("leaves a short last_error intact", async () => {
    const handler = vi.fn(async () => {
      throw new Error("network");
    });
    const { pool } = await run([claimedEvent({ attempts: 2 })], { [TYPE]: handler });

    // The reschedule write's fourth parameter is `lastError` (id, claimToken, availableAt, lastError).
    const rescheduleIndex = pool.queries.findIndex((sql) => sql.includes("SET status = 'pending'"));
    expect(pool.params[rescheduleIndex]?.[3]).toBe("network");
  });
});
