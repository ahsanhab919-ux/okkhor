/**
 * The outbox's composition-root configuration — the env-derived switches the relay and the producer
 * routes share.
 *
 * Two decisions live here so they are made in exactly one place:
 *
 * - **Is the outbox the delivery path?** (`isOutboxEnabled`) — true only when a durable database is
 *   configured *and* the relay is not switched off. The producer routes consult it to decide whether
 *   the durable event (appended inside the domain transaction) or the legacy in-process notify is
 *   the path. In memory-mode development (`NODE_ENV=test`, no `DATABASE_URL`) it is `false`, so the
 *   historical synchronous behavior is preserved.
 * - **How does the relay run?** (`readOutboxRelayOptions`) — the batch size, lease, attempt budget,
 *   and interval, each overridable by an `OUTBOX_*` variable with the design's defaults.
 */

export const OUTBOX_RELAY_DEFAULTS = {
  intervalMs: 2_000,
  batchSize: 25,
  maxAttempts: 8,
  leaseMs: 60_000,
} as const;

function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Whether the durable outbox is the delivery path. Requires a configured database (there is nothing
 * to append to otherwise) and the relay not explicitly disabled.
 */
export function isOutboxEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL) && process.env.OUTBOX_RELAY_ENABLED !== "false";
}

/** The relay's tunables, read once from the environment with the design's defaults. */
export function readOutboxRelayOptions(): {
  intervalMs: number;
  batchSize: number;
  maxAttempts: number;
  leaseMs: number;
} {
  return {
    intervalMs: readPositiveInt(process.env.OUTBOX_RELAY_INTERVAL_MS, OUTBOX_RELAY_DEFAULTS.intervalMs),
    batchSize: readPositiveInt(process.env.OUTBOX_RELAY_BATCH_SIZE, OUTBOX_RELAY_DEFAULTS.batchSize),
    maxAttempts: readPositiveInt(process.env.OUTBOX_MAX_ATTEMPTS, OUTBOX_RELAY_DEFAULTS.maxAttempts),
    leaseMs: readPositiveInt(process.env.OUTBOX_LEASE_MS, OUTBOX_RELAY_DEFAULTS.leaseMs),
  };
}
