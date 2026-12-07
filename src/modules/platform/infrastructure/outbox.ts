import { randomUUID } from "node:crypto";

import type { Pool, PoolClient } from "pg";

import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export type { OutboxEventInput };

/**
 * The transactional outbox — the platform seam that closes the dual-write gap.
 *
 * A domain write and the *intent* to act on it (a notification, later a webhook) commit **together**
 * by appending an `outbox_events` row on the caller's connection inside its own transaction. A
 * dedicated relay then claims pending rows and dispatches them at least once. The design is in
 * `docs/archive/superpowers/specs/2026-12-07-transactional-outbox-design.md`.
 *
 * This module owns the **storage primitives** only — append, transaction, claim, and the terminal
 * transitions. The dispatch loop and the `type → handler` registry live at the composition root
 * (`app/outbox/`), so this file stays a pure Postgres adapter.
 */

/** One claimed row, as the relay dispatches it. */
export type ClaimedOutboxEvent = {
  id: string;
  type: string;
  payload: unknown;
  /** The attempt number *after* this claim (the claim increments on read). */
  attempts: number;
  /**
   * The **claim token**: the `locked_at` stamped at claim time, as text. Every terminal write
   * carries it back so a worker whose lease expired cannot overwrite the result of the newer worker
   * that reclaimed the row (`P1`).
   */
  claimToken: string;
};

/**
 * The relay's configurable window: how many to claim and how long a claim's lease lasts.
 */
export type ClaimOutboxOptions = {
  /** Max rows per claim (a disjoint batch thanks to `FOR UPDATE SKIP LOCKED`). */
  batchSize: number;
  /** A claim older than this is reclaimable — the crash-after-claim recovery window. */
  leaseMs: number;
};

/** The informational operational read for `/api/health/ready`. */
export type OutboxHealth = {
  pending: number;
  failed: number;
  oldestPendingAgeMs: number | null;
};

/**
 * Appends one event on the caller's client, joining the caller's transaction. `ON CONFLICT DO
 * NOTHING` makes a repeated enqueue a no-op (the partial unique index on `dedupe_key`).
 */
export async function appendOutboxEvent(client: PoolClient, event: OutboxEventInput): Promise<void> {
  await client.query(
    `
      INSERT INTO outbox_events (id, type, payload, dedupe_key, status, attempts, available_at, created_at, updated_at)
      VALUES ($1, $2, $3, $4, 'pending', 0, now(), now(), now())
      ON CONFLICT DO NOTHING
    `,
    [randomUUID(), event.type, JSON.stringify(event.payload), event.dedupeKey ?? null],
  );
}

/**
 * Runs `fn` inside a transaction on a pooled connection: `BEGIN … COMMIT`, `ROLLBACK` on a throw,
 * and always releases the client. The seam for a repository that wraps a domain write and its
 * `appendOutboxEvent` so the two commit or roll back together.
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getSharedPostgresPool().connect();

  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});

    throw error;
  } finally {
    client.release();
  }
}

/**
 * Claims a disjoint batch of due rows for dispatch. `FOR UPDATE SKIP LOCKED` lets concurrent relays
 * claim independent batches without a distributed lock (`D5`); the lease folds crash-after-claim
 * recovery into the same statement, so no reaper process is needed. Each row is returned with its
 * claim token (`locked_at`) that the terminal writes must present.
 */
export async function claimOutboxBatch(
  pool: Pool,
  { batchSize, leaseMs }: ClaimOutboxOptions,
): Promise<ClaimedOutboxEvent[]> {
  const result = await pool.query<ClaimedOutboxEvent>(
    `
      WITH claimed AS (
        SELECT id FROM outbox_events
        WHERE (status = 'pending'    AND available_at <= now())
           OR (status = 'processing' AND locked_at  <  now() - ($2::text || ' milliseconds')::interval)
        ORDER BY available_at, created_at
        LIMIT $1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE outbox_events o
      SET status = 'processing', locked_at = now(), attempts = o.attempts + 1, updated_at = now()
      FROM claimed WHERE o.id = claimed.id
      RETURNING o.id, o.type, o.payload, o.attempts, o.locked_at::text AS "claimToken"
    `,
    [batchSize, String(leaseMs)],
  );

  return result.rows;
}

/**
 * Marks a claimed row delivered — the write-once terminal success state. The update is keyed on the
 * claim token, so a stale worker whose lease expired (and whose row was reclaimed) writes nothing;
 * it resolves `false` and the current claim keeps ownership (`P1`).
 */
export async function markOutboxPublished(
  pool: Pool,
  { id, claimToken }: { id: string; claimToken: string },
): Promise<boolean> {
  const result = await pool.query(
    "UPDATE outbox_events SET status = 'published', updated_at = now() WHERE id = $1 AND locked_at = $2::timestamptz",
    [id, claimToken],
  );

  return result.rowCount === 1;
}

/**
 * Returns a claimed row to `pending` with a future `available_at` and the failure recorded. Guarded
 * by the claim token, so a stale worker cannot reschedule a row a newer worker now owns (`P1`).
 */
export async function rescheduleOutboxEvent(
  pool: Pool,
  {
    id,
    claimToken,
    availableAt,
    lastError,
  }: { id: string; claimToken: string; availableAt: Date; lastError: string },
): Promise<boolean> {
  const result = await pool.query(
    `
      UPDATE outbox_events
      SET status = 'pending', available_at = $3, last_error = $4, locked_at = NULL, updated_at = now()
      WHERE id = $1 AND locked_at = $2::timestamptz
    `,
    [id, claimToken, availableAt.toISOString(), lastError],
  );

  return result.rowCount === 1;
}

/**
 * Moves a claimed row to the retained dead-letter terminal state. Guarded by the claim token, so a
 * stale worker cannot dead-letter a row a newer worker now owns (`P1`).
 */
export async function markOutboxFailed(
  pool: Pool,
  { id, claimToken, lastError }: { id: string; claimToken: string; lastError: string },
): Promise<boolean> {
  const result = await pool.query(
    "UPDATE outbox_events SET status = 'failed', last_error = $3, locked_at = NULL, updated_at = now() WHERE id = $1 AND locked_at = $2::timestamptz",
    [id, claimToken, lastError],
  );

  return result.rowCount === 1;
}

/**
 * The informational readiness read: how much is waiting, how old the oldest wait is, and how many
 * are dead-lettered. A backlog never flips readiness — it makes a stuck relay visible.
 */
export async function getOutboxHealth(): Promise<OutboxHealth> {
  const result = await getSharedPostgresPool().query<{
    pending: string;
    failed: string;
    oldest_available_at: Date | string | null;
  }>(
    `
      SELECT
        COUNT(*) FILTER (WHERE status IN ('pending', 'processing')) AS pending,
        COUNT(*) FILTER (WHERE status = 'failed') AS failed,
        MIN(available_at) FILTER (WHERE status = 'pending') AS oldest_available_at
      FROM outbox_events
    `,
  );

  const row = result.rows[0];
  const oldest = row?.oldest_available_at ? new Date(row.oldest_available_at) : null;

  return {
    pending: Number.parseInt(row?.pending ?? "0", 10),
    failed: Number.parseInt(row?.failed ?? "0", 10),
    oldestPendingAgeMs: oldest ? Math.max(0, Date.now() - oldest.getTime()) : null,
  };
}

/** Backoff for a retry: `min(5s · 2^(attempts-1), 15min)` plus up to 1s of jitter. */
export function computeOutboxBackoffMs(attempts: number, random: () => number = Math.random): number {
  const base = Math.min(5_000 * 2 ** Math.max(0, attempts - 1), 900_000);

  return base + Math.floor(random() * 1_000);
}
