import {
  applyRecordToBucket,
  emptyRollupBucket,
  hourBucketStart,
  minuteBucketStart,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import { getQoeConsumer, type QoeConsumer } from "@/src/modules/analytics/infrastructure/qoe-k2-consumer";
import {
  getQoeRollupRepository,
  type QoeRollupRepository,
  type QoeRollupWrite,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

import { createLogger } from "@/src/modules/platform/infrastructure/logger";

import type { RecurringJob } from "./recurring-job-runner";

const log = createLogger("qoe-rollup");
let warnedUnreachable = false;

/**
 * The K2 QoE rollup — the consumer of the QoE subscription (§6.5), owning **cadence only** like the
 * transcode drain. One tick drains one bounded batch, dedupes each session by its deterministic id
 * (only a newly-inserted session is rolled up, so a redelivered batch never double-counts), and
 * settles the batch. Correctness lives in the repository's `ON CONFLICT DO NOTHING` and the additive
 * rollups, so this file is safe to run on every node.
 */

/** 30s: often enough to keep the rollups current, rarely enough to stay idle when K2 is empty. */
export const QOE_ROLLUP_TICK_MS = 30_000;

export type QoeRollupRunnerDeps = {
  /** The K2 consumer; `null` is explicitly dark, `undefined` resolves it from the environment. */
  consumer?: QoeConsumer | null;
  /** The rollup repository; defaults to the env-selected one. */
  repository?: QoeRollupRepository;
};

/** The four deltas one session contributes: `(minute, hour) × (episode, platform)` (§6.6). */
function rollupWrites(record: QoeSessionRecord): QoeRollupWrite[] {
  const minute = minuteBucketStart(record.occurredAt);
  const hour = hourBucketStart(record.occurredAt);

  return [
    {
      granularity: "minute",
      bucket: applyRecordToBucket(emptyRollupBucket(minute, record.lane, record.episodeId), record),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(hour, record.lane, record.episodeId), record),
    },
    {
      granularity: "minute",
      bucket: applyRecordToBucket(emptyRollupBucket(minute, record.lane, null), record),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(hour, record.lane, null), record),
    },
  ];
}

/**
 * Drains one bounded K2 batch and materializes it (§6.5): decode → dedupe → increment rollups → ack.
 * A batch whose materialization throws is nacked for redelivery. Returns the number of newly-recorded
 * sessions (a replay contributes zero).
 */
export async function runQoeRollup(deps: QoeRollupRunnerDeps = {}): Promise<number> {
  const consumer = deps.consumer === undefined ? getQoeConsumer() : deps.consumer;

  if (!consumer) {
    return 0;
  }

  const repository = deps.repository ?? getQoeRollupRepository();
  let batch;
  try {
    batch = await consumer.consume();
    warnedUnreachable = false;
  } catch (error) {
    // In local/offline dev, K2 env vars may point to an unreachable host; log once rather than
    // failing every 30s tick with `TypeError: fetch failed`.
    if (error instanceof TypeError && process.env.NODE_ENV !== "production") {
      if (!warnedUnreachable) {
        warnedUnreachable = true;
        log.warn("qoe-rollup K2 endpoint unreachable; skipping tick", {
          error: error.message,
        });
      }

      return 0;
    }

    throw error;
  }

  if (batch.records.length === 0) {
    if (batch.batchId) {
      await consumer.ack(batch.batchId);
    }

    return 0;
  }

  let recorded = 0;

  try {
    for (const record of batch.records) {
      if (await repository.upsertSession(record)) {
        await repository.incrementRollups(rollupWrites(record));
        recorded += 1;
      }
    }
  } catch (error) {
    if (batch.batchId) {
      await consumer.nack(batch.batchId);
    }

    throw error;
  }

  if (batch.batchId) {
    await consumer.ack(batch.batchId);
  }

  return recorded;
}

/** The scheduled wiring: the K2 rollup drain, at its own cadence, resolving the consumer each tick. */
export function createQoeRollupRecurringJob(): RecurringJob {
  return {
    name: "qoe-rollup",
    intervalMs: QOE_ROLLUP_TICK_MS,
    run: () => runQoeRollup(),
  };
}
