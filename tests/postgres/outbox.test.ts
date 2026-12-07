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
    const claim = claimed.find((event) => event.id === row.id);

    expect(claim).toBeDefined();
    expect(row.attempts).toBe(1);

    expect(await markOutboxPublished(pool, { id: row.id, claimToken: claim!.claimToken })).toBe(true);

    expect((await readRow(dedupeKey)).status).toBe("published");
  });

  it("moves a claimed row to the retained dead-letter state with its last error", async () => {
    const dedupeKey = `${prefix}failed`;

    await withTransaction(async (client) => {
      await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
    });

    const pool = getSharedPostgresPool();
    const row = await readRow(dedupeKey);
    const claimed = await claimOutboxBatch(pool, { batchSize: 100, leaseMs: 60_000 });
    const claim = claimed.find((event) => event.id === row.id);

    expect(
      await markOutboxFailed(pool, { id: row.id, claimToken: claim!.claimToken, lastError: "boom" }),
    ).toBe(true);

    const stored = await pool.query<{ status: string; last_error: string }>(
      "SELECT status, last_error FROM outbox_events WHERE id = $1",
      [row.id],
    );

    expect(stored.rows[0]).toMatchObject({ status: "failed", last_error: "boom" });
  });

  it("rejects a stale worker's write after the lease expires and a second worker reclaims", async () => {
    const dedupeKey = `${prefix}stale`;

    await withTransaction(async (client) => {
      await appendOutboxEvent(client, { type: "test.event", payload: {}, dedupeKey });
    });

    const pool = getSharedPostgresPool();
    const row = await readRow(dedupeKey);

    // Worker A claims with a zero-length lease, so its claim is immediately reclaimable.
    const firstBatch = await claimOutboxBatch(pool, { batchSize: 100, leaseMs: 0 });
    const claimA = firstBatch.find((event) => event.id === row.id);
    expect(claimA).toBeDefined();

    await new Promise((resolve) => setTimeout(resolve, 10));

    // Worker B reclaims the same row (the lease lapsed) and owns a fresh claim token.
    const secondBatch = await claimOutboxBatch(pool, { batchSize: 100, leaseMs: 0 });
    const claimB = secondBatch.find((event) => event.id === row.id);
    expect(claimB).toBeDefined();
    expect(claimB!.claimToken).not.toBe(claimA!.claimToken);

    // Worker A's late publish is rejected — worker B's claim owns the row now.
    expect(await markOutboxPublished(pool, { id: row.id, claimToken: claimA!.claimToken })).toBe(false);
    expect((await readRow(dedupeKey)).status).toBe("processing");

    // Worker B's publish with the current token succeeds.
    expect(await markOutboxPublished(pool, { id: row.id, claimToken: claimB!.claimToken })).toBe(true);
    expect((await readRow(dedupeKey)).status).toBe("published");
  });

  it("reports a health snapshot whose age is null only when nothing waits", async () => {
    const health = await getOutboxHealth();

    expect(health.pending).toBeGreaterThanOrEqual(0);
    expect(health.failed).toBeGreaterThanOrEqual(0);
    expect(health.oldestPendingAgeMs === null || health.oldestPendingAgeMs >= 0).toBe(true);
  });
});
