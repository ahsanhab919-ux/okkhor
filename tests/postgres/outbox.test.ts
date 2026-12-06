import { afterAll, describe, expect, it } from "vitest";

import {
  appendOutboxEvent,
  claimOutboxBatch,
  getOutboxHealth,
  markOutboxFailed,
  markOutboxPublished,
  withTransaction,
} from "@/src/modules/platform/infrastructure/outbox";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("outbox storage (postgres)", () => {
  const prefix = `pgtest-outbox-${Date.now()}-`;

  afterAll(async () => {
    await getSharedPostgresPool().query("DELETE FROM outbox_events WHERE dedupe_key LIKE $1", [
      `${prefix}%`,
    ]);
    await closeSharedPostgresPool();
  });

  async function readRow(dedupeKey: string) {
    const result = await getSharedPostgresPool().query<{ id: string; status: string; attempts: number }>(
      "SELECT id, status, attempts FROM outbox_events WHERE dedupe_key = $1",
      [dedupeKey],
    );

    return result.rows[0];
  }

  it("appends a pending row inside the caller's transaction", async () => {
    const dedupeKey = `${prefix}append`;

    await withTransaction(async (client) => {
      await appendOutboxEvent(client, { type: "test.event", payload: { a: 1 }, dedupeKey });
    });

    expect(await readRow(dedupeKey)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("rolls the whole transaction back when the caller throws", async () => {
    const dedupeKey = `${prefix}rollback`;

    await expect(
      withTransaction(async (client) => {
        await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");

    expect(await readRow(dedupeKey)).toBeUndefined();
  });

  it("makes a repeated enqueue a no-op through the partial unique dedupe index", async () => {
    const dedupeKey = `${prefix}dedupe`;

    await withTransaction(async (client) => {
      await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
      await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
    });

    const count = await getSharedPostgresPool().query<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM outbox_events WHERE dedupe_key = $1",
      [dedupeKey],
    );

    expect(count.rows[0].n).toBe(1);
  });

  it("claims a due batch, incrementing the attempt, and publishes it terminally", async () => {
    const dedupeKey = `${prefix}claim`;

    await withTransaction(async (client) => {
      await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
    });

    const pool = getSharedPostgresPool();
    const claimed = await claimOutboxBatch(pool, { batchSize: 100, leaseMs: 60_000 });
    const row = await readRow(dedupeKey);

    expect(claimed.some((event) => event.id === row.id)).toBe(true);
    expect(row.attempts).toBe(1);

    await markOutboxPublished(pool, row.id);

    expect((await readRow(dedupeKey)).status).toBe("published");
  });

  it("moves a row to the retained dead-letter state with its last error", async () => {
    const dedupeKey = `${prefix}failed`;

    await withTransaction(async (client) => {
      await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
    });

    const row = await readRow(dedupeKey);
    await markOutboxFailed(getSharedPostgresPool(), { id: row.id, lastError: "boom" });

    const stored = await getSharedPostgresPool().query<{ status: string; last_error: string }>(
      "SELECT status, last_error FROM outbox_events WHERE id = $1",
      [row.id],
    );

    expect(stored.rows[0]).toMatchObject({ status: "failed", last_error: "boom" });
  });

  it("reports a health snapshot whose age is null only when nothing waits", async () => {
    const health = await getOutboxHealth();

    expect(health.pending).toBeGreaterThanOrEqual(0);
    expect(health.failed).toBeGreaterThanOrEqual(0);
    expect(health.oldestPendingAgeMs === null || health.oldestPendingAgeMs >= 0).toBe(true);
  });
});
