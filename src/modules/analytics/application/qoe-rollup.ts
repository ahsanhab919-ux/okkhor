import type { QoeLane, QoeRollupBucket, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

/** Truncates an instant to the start of its minute (UTC), as an ISO-8601 string (§6.6). */
export function minuteBucketStart(occurredAt: string): string {
  const ms = Date.parse(occurredAt);

  return new Date(Math.floor(ms / MS_PER_MINUTE) * MS_PER_MINUTE).toISOString();
}

/** Truncates an instant to the start of its hour (UTC), as an ISO-8601 string (§6.6). */
export function hourBucketStart(occurredAt: string): string {
  const ms = Date.parse(occurredAt);

  return new Date(Math.floor(ms / MS_PER_HOUR) * MS_PER_HOUR).toISOString();
}

/**
 * A zeroed bucket for one `(bucket_start, lane, episode_id)` key (§6.6); `episodeId: null` is the
 * platform-wide rollup.
 */
export function emptyRollupBucket(
  bucketStart: string,
  lane: QoeLane,
  episodeId: string | null,
): QoeRollupBucket {
  return {
    bucketStart,
    lane,
    episodeId,
    sessions: 0,
    deliveredSeconds: 0,
    deliveredBytes: 0,
    rebufferCount: 0,
    rebufferSeconds: 0,
    failures: 0,
    completions: 0,
    mismatches: 0,
  };
}

/**
 * Folds one session's measurement into its bucket (§6.6): the session count and the delivered volume
 * are summed, and each quality event is tallied. Returns a new bucket (the input is not mutated), so
 * the caller always holds a deterministic value to upsert.
 */
export function applyRecordToBucket(
  bucket: QoeRollupBucket,
  record: QoeSessionRecord,
): QoeRollupBucket {
  return {
    ...bucket,
    sessions: bucket.sessions + 1,
    deliveredSeconds: bucket.deliveredSeconds + record.playedSeconds,
    deliveredBytes: bucket.deliveredBytes + record.deliveredBytes,
    rebufferCount: bucket.rebufferCount + record.rebufferCount,
    rebufferSeconds: bucket.rebufferSeconds + record.rebufferSeconds,
    failures: bucket.failures + record.failures,
    completions: bucket.completions + (record.completed ? 1 : 0),
    mismatches: bucket.mismatches + (record.laneMismatch ? 1 : 0),
  };
}
