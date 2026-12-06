import type { Pool } from "pg";
import { ZodError } from "zod";

import { createLogger } from "@/src/modules/platform/infrastructure/logger";
import { incrementCounter, setGauge } from "@/src/modules/platform/infrastructure/metrics";
import {
  claimOutboxBatch,
  computeOutboxBackoffMs,
  markOutboxFailed,
  markOutboxPublished,
  rescheduleOutboxEvent,
} from "@/src/modules/platform/infrastructure/outbox";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

/**
 * The outbox relay — the in-process loop that turns appended events into delivered ones.
 *
 * It runs beside the scheduler from `instrumentation.ts`, behind the same runtime guard and its own
 * `OUTBOX_RELAY_ENABLED` switch. Each pass claims a disjoint batch (`FOR UPDATE SKIP LOCKED`),
 * dispatches every row to its handler, and writes back one of three outcomes:
 *
 * - **published** — the handler succeeded; the terminal success state.
 * - **retried** — the handler threw a transient error; the row returns to `pending` with a backoff.
 * - **failed** — the type is unknown or the payload failed validation, or the attempt budget is
 *   spent; the retained dead-letter state an operator inspects.
 *
 * Ordering is not guaranteed and delivery is at-least-once (`D4`, `D5`): a handler is idempotent
 * through the producer's `(recipient_id, dedupe_key)` index. The loop holds no distributed lock —
 * two relays simply claim different rows.
 */

export type OutboxHandler = (payload: unknown) => Promise<void>;

export type OutboxRelayOptions = {
  handlers: Record<string, OutboxHandler>;
  /** Defaults to the shared pooled connection; injectable for tests. */
  pool?: Pool;
  batchSize?: number;
  leaseMs?: number;
  maxAttempts?: number;
  intervalMs?: number;
  now?: () => Date;
};

export type OutboxRelaySummary = {
  claimed: number;
  published: number;
  retried: number;
  failed: number;
};

export type OutboxRelayLoop = {
  /** Run one claim-and-dispatch pass. Exposed for tests and an operator's one-off run. */
  runOnce: () => Promise<OutboxRelaySummary>;
  /** Stop the underlying timer. Idempotent. */
  stop: () => void;
};

const DEFAULTS = { batchSize: 25, leaseMs: 60_000, maxAttempts: 8, intervalMs: 2_000 };

const log = createLogger("outbox.relay");

function emptySummary(): OutboxRelaySummary {
  return { claimed: 0, published: 0, retried: 0, failed: 0 };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * One claim-and-dispatch pass. Resolves to a summary of what happened; it never throws for a single
 * failing handler (that is a per-row outcome), only if the claim itself fails.
 */
export async function runOutboxRelayOnce(options: OutboxRelayOptions): Promise<OutboxRelaySummary> {
  const pool = options.pool ?? getSharedPostgresPool();
  const batchSize = options.batchSize ?? DEFAULTS.batchSize;
  const leaseMs = options.leaseMs ?? DEFAULTS.leaseMs;
  const maxAttempts = options.maxAttempts ?? DEFAULTS.maxAttempts;
  const now = options.now ?? (() => new Date());

  const claimed = await claimOutboxBatch(pool, { batchSize, leaseMs });
  const summary = emptySummary();
  summary.claimed = claimed.length;

  setGauge("outbox.batch_size", claimed.length);

  for (const event of claimed) {
    const startedAt = Date.now();
    const handler = options.handlers[event.type];

    let outcome: "published" | "retried" | "failed";
    let failure: string | undefined;

    if (handler === undefined) {
      outcome = "failed";
      failure = `No handler registered for "${event.type}".`;
    } else {
      try {
        await handler(event.payload);
        outcome = "published";
      } catch (error) {
        failure = errorMessage(error);

        // A schema miss is a code/schema skew, not a transient fault — surface it immediately.
        if (error instanceof ZodError) {
          outcome = "failed";
          failure = `Payload failed validation: ${failure}`;
        } else if (event.attempts >= maxAttempts) {
          outcome = "failed";
        } else {
          outcome = "retried";
        }
      }
    }

    if (outcome === "published") {
      await markOutboxPublished(pool, event.id);
      summary.published += 1;
    } else if (outcome === "failed") {
      await markOutboxFailed(pool, { id: event.id, lastError: failure ?? "unknown" });
      summary.failed += 1;
    } else {
      const availableAt = new Date(now().getTime() + computeOutboxBackoffMs(event.attempts));
      await rescheduleOutboxEvent(pool, { id: event.id, availableAt, lastError: failure ?? "unknown" });
      summary.retried += 1;
    }

    log.info("Event processed.", {
      id: event.id,
      type: event.type,
      attempt: event.attempts,
      outcome,
      durationMs: Date.now() - startedAt,
    });
    incrementCounter("outbox.events", { outcome });
  }

  return summary;
}

/**
 * Starts the relay on its own timer (`unref`ed so it never holds the process open). A pass already
 * in flight makes the next timer fire a no-op, so a slow batch cannot stack.
 */
export function startOutboxRelay(options: OutboxRelayOptions): OutboxRelayLoop {
  const intervalMs = options.intervalMs ?? DEFAULTS.intervalMs;
  let stopped = false;
  let inFlight = false;

  async function runOnce(): Promise<OutboxRelaySummary> {
    if (stopped || inFlight) {
      return emptySummary();
    }

    inFlight = true;

    try {
      return await runOutboxRelayOnce(options);
    } catch (error) {
      log.error("Relay pass failed.", {}, error);
      incrementCounter("outbox.relay_errors");

      return emptySummary();
    } finally {
      inFlight = false;
    }
  }

  const handle = setInterval(() => void runOnce(), intervalMs);

  if (typeof (handle as { unref?: () => void }).unref === "function") {
    (handle as { unref: () => void }).unref();
  }

  return {
    runOnce,
    stop: () => {
      stopped = true;
      clearInterval(handle);
    },
  };
}
