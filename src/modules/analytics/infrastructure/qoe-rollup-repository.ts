import type { Pool } from "pg";

import { emptyRollupBucket } from "@/src/modules/analytics/application/qoe-rollup";
import type { AnalyticsWindow } from "@/src/modules/analytics/domain/analytics-types";
import type { QoeLane, QoeRollupBucket, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

/**
 * The stored stand-in for a platform-wide rollup row. Postgres treats `NULL`s as distinct in a unique
 * key, so `episode_id` is `NOT NULL` and this sentinel marks the platform rollup; it is mapped back to
 * `null` on read, so the domain type keeps `episodeId: string | null` (§6.6).
 *
 * The value must be ordinary UTF-8 text: PostgreSQL cannot store or bind a NUL byte (`0x00`) in a
 * `text` column, so the original `"\u0000platform"` raised `invalid byte sequence for encoding
 * "UTF8": 0x00` on every rollup read and write. It only has to be a string no real `episode_id`
 * (a UUID) can equal.
 */
export const PLATFORM_EPISODE_SENTINEL = "__platform__";

/** Which rollup table a delta targets (§6.6). */
export type QoeRollupGranularity = "minute" | "hour";

/** One bucket delta to add into a rollup table. */
export type QoeRollupWrite = {
  granularity: QoeRollupGranularity;
  bucket: QoeRollupBucket;
};

/** The platform-wide rollup plus the raw sessions overlapping a window (§6.8). */
export type QoeSummary = {
  /** The `episode_id IS NULL` hourly rollup, one bucket per lane. */
  platform: QoeRollupBucket[];
  /** The raw session measurements in the window — the source of the startup/rendition percentiles. */
  sessions: QoeSessionRecord[];
};

/** One episode's QoE totals across the window (§6.8) — a drill-down row. */
export type QoeEpisodeSummary = {
  episodeId: string;
  sessions: number;
  deliveredSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  failures: number;
  completions: number;
  mismatches: number;
};

/** The persistence port for materialized QoE (§6.5, §6.6, §6.8). */
export type QoeRollupRepository = {
  /** Inserts a session if its deterministic id is new; returns whether it was inserted (§6.5). */
  upsertSession(record: QoeSessionRecord): Promise<boolean>;
  /** Adds one or more bucket deltas into their rollup tables (§6.6). */
  incrementRollups(writes: QoeRollupWrite[]): Promise<void>;
  /** The platform rollup and the raw sessions overlapping the window, optionally one lane. */
  qoeSummary(window: AnalyticsWindow, lane?: QoeLane): Promise<QoeSummary>;
  /** Per-episode totals over the window, optionally limited to `episodeIds` (§6.8). */
  perEpisodeQoe(window: AnalyticsWindow, episodeIds?: string[]): Promise<QoeEpisodeSummary[]>;
};

type QoeRollupStore = {
  sessions: Map<string, QoeSessionRecord>;
  minute: Map<string, QoeRollupBucket>;
  hour: Map<string, QoeRollupBucket>;
};

declare global {
  var __okkhorQoeRollupStore: QoeRollupStore | undefined;
  var __okkhorMemoryQoeRollupRepository: QoeRollupRepository | undefined;
  var __okkhorPostgresQoeRollupRepository: QoeRollupRepository | undefined;
}

function createStore(): QoeRollupStore {
  return { sessions: new Map(), minute: new Map(), hour: new Map() };
}

/** A deterministic key for a bucket; the platform rollup keys on the sentinel. */
function rollupKey(bucket: QoeRollupBucket): string {
  return `${bucket.bucketStart}|${bucket.lane}|${bucket.episodeId ?? PLATFORM_EPISODE_SENTINEL}`;
}

/** Adds a delta bucket's counters onto a base bucket, leaving the identity fields intact. */
function addBuckets(base: QoeRollupBucket, delta: QoeRollupBucket): QoeRollupBucket {
  return {
    ...base,
    sessions: base.sessions + delta.sessions,
    deliveredSeconds: base.deliveredSeconds + delta.deliveredSeconds,
    deliveredBytes: base.deliveredBytes + delta.deliveredBytes,
    rebufferCount: base.rebufferCount + delta.rebufferCount,
    rebufferSeconds: base.rebufferSeconds + delta.rebufferSeconds,
    failures: base.failures + delta.failures,
    completions: base.completions + delta.completions,
    mismatches: base.mismatches + delta.mismatches,
  };
}

/** A half-open `[since, until)` test on a stored instant or bucket-start string. */
function inWindow(instant: string, window: AnalyticsWindow): boolean {
  return instant >= window.since && instant < window.until;
}

/** Sorts per-episode rows by `episodeId` ascending — a stable dashboard order. */
function compareEpisodeRows(left: QoeEpisodeSummary, right: QoeEpisodeSummary): number {
  if (left.episodeId === right.episodeId) {
    return 0;
  }

  return left.episodeId < right.episodeId ? -1 : 1;
}

function createMemoryQoeRollupRepository(): QoeRollupRepository {
  return {
    async upsertSession(record) {
      const store = getQoeRollupStore();

      if (store.sessions.has(record.id)) {
        return false;
      }

      store.sessions.set(record.id, record);

      return true;
    },
    async incrementRollups(writes) {
      const store = getQoeRollupStore();

      for (const { granularity, bucket } of writes) {
        const table = granularity === "hour" ? store.hour : store.minute;
        const key = rollupKey(bucket);
        const base =
          table.get(key) ?? emptyRollupBucket(bucket.bucketStart, bucket.lane, bucket.episodeId);
        table.set(key, addBuckets(base, bucket));
      }
    },
    async qoeSummary(window, lane) {
      const store = getQoeRollupStore();
      const platform = Array.from(store.hour.values()).filter(
        (bucket) =>
          bucket.episodeId === null &&
          inWindow(bucket.bucketStart, window) &&
          (lane === undefined || bucket.lane === lane),
      );
      const sessions = Array.from(store.sessions.values()).filter(
        (session) =>
          inWindow(session.occurredAt, window) && (lane === undefined || session.lane === lane),
      );

      return { platform, sessions };
    },
    async perEpisodeQoe(window, episodeIds) {
      const store = getQoeRollupStore();
      const totals = new Map<string, QoeEpisodeSummary>();

      for (const bucket of store.hour.values()) {
        const episodeId = bucket.episodeId;

        if (episodeId === null || !inWindow(bucket.bucketStart, window)) {
          continue;
        }

        if (episodeIds !== undefined && !episodeIds.includes(episodeId)) {
          continue;
        }

        const current =
          totals.get(episodeId) ?? {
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

        current.sessions += bucket.sessions;
        current.deliveredSeconds += bucket.deliveredSeconds;
        current.deliveredBytes += bucket.deliveredBytes;
        current.rebufferCount += bucket.rebufferCount;
        current.rebufferSeconds += bucket.rebufferSeconds;
        current.failures += bucket.failures;
        current.completions += bucket.completions;
        current.mismatches += bucket.mismatches;
        totals.set(episodeId, current);
      }

      return Array.from(totals.values()).sort(compareEpisodeRows);
    },
  };
}

type QoeSessionRow = {
  id: string;
  user_id: string | null;
  episode_id: string | null;
  lane: string;
  expected_lane: string | null;
  lane_mismatch: boolean;
  startup_ms: number;
  played_seconds: number;
  delivered_bytes: number;
  rebuffer_count: number;
  rebuffer_seconds: number;
  rendition_height: number;
  rendition_switches: number;
  failures: number;
  completed: boolean;
  occurred_at: Date | string;
};

type QoeRollupRow = {
  bucket_start: Date | string;
  lane: string;
  episode_id: string;
  sessions: number;
  delivered_seconds: number;
  delivered_bytes: number;
  rebuffer_count: number;
  rebuffer_seconds: number;
  failures: number;
  completions: number;
  mismatches: number;
};

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSessionRow(row: QoeSessionRow): QoeSessionRecord {
  return {
    id: row.id,
    sessionId: row.id,
    userId: row.user_id,
    episodeId: row.episode_id,
    lane: row.lane as QoeLane,
    expectedLane: (row.expected_lane as QoeLane | null) ?? null,
    laneMismatch: row.lane_mismatch,
    startupMs: Number(row.startup_ms),
    playedSeconds: Number(row.played_seconds),
    deliveredBytes: Number(row.delivered_bytes),
    rebufferCount: row.rebuffer_count,
    rebufferSeconds: Number(row.rebuffer_seconds),
    renditionHeight: row.rendition_height,
    renditionSwitches: row.rendition_switches,
    failures: row.failures,
    completed: row.completed,
    occurredAt: toIso(row.occurred_at),
  };
}

function mapRollupRow(row: QoeRollupRow): QoeRollupBucket {
  return {
    bucketStart: toIso(row.bucket_start),
    lane: row.lane as QoeLane,
    episodeId: row.episode_id === PLATFORM_EPISODE_SENTINEL ? null : row.episode_id,
    sessions: row.sessions,
    deliveredSeconds: Number(row.delivered_seconds),
    deliveredBytes: Number(row.delivered_bytes),
    rebufferCount: row.rebuffer_count,
    rebufferSeconds: Number(row.rebuffer_seconds),
    failures: row.failures,
    completions: row.completions,
    mismatches: row.mismatches,
  };
}

function createPostgresQoeRollupRepository(pool: Pool): QoeRollupRepository {
  return {
    async upsertSession(record) {
      const result = await pool.query(
        `
          INSERT INTO qoe_sessions (
            id, user_id, episode_id, lane, expected_lane, lane_mismatch, startup_ms,
            played_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, rendition_height,
            rendition_switches, failures, completed, occurred_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          record.id,
          record.userId,
          record.episodeId,
          record.lane,
          record.expectedLane,
          record.laneMismatch,
          record.startupMs,
          record.playedSeconds,
          record.deliveredBytes,
          record.rebufferCount,
          record.rebufferSeconds,
          record.renditionHeight,
          record.renditionSwitches,
          record.failures,
          record.completed,
          record.occurredAt,
        ],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async incrementRollups(writes) {
      for (const { granularity, bucket } of writes) {
        const table = granularity === "hour" ? "qoe_rollup_hour" : "qoe_rollup_minute";

        await pool.query(
          `
            INSERT INTO ${table} (
              bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes,
              rebuffer_count, rebuffer_seconds, failures, completions, mismatches
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            ON CONFLICT (bucket_start, lane, episode_id) DO UPDATE SET
              sessions = ${table}.sessions + EXCLUDED.sessions,
              delivered_seconds = ${table}.delivered_seconds + EXCLUDED.delivered_seconds,
              delivered_bytes = ${table}.delivered_bytes + EXCLUDED.delivered_bytes,
              rebuffer_count = ${table}.rebuffer_count + EXCLUDED.rebuffer_count,
              rebuffer_seconds = ${table}.rebuffer_seconds + EXCLUDED.rebuffer_seconds,
              failures = ${table}.failures + EXCLUDED.failures,
              completions = ${table}.completions + EXCLUDED.completions,
              mismatches = ${table}.mismatches + EXCLUDED.mismatches
          `,
          [
            bucket.bucketStart,
            bucket.lane,
            bucket.episodeId ?? PLATFORM_EPISODE_SENTINEL,
            bucket.sessions,
            bucket.deliveredSeconds,
            bucket.deliveredBytes,
            bucket.rebufferCount,
            bucket.rebufferSeconds,
            bucket.failures,
            bucket.completions,
            bucket.mismatches,
          ],
        );
      }
    },
    async qoeSummary({ since, until }, lane) {
      const rollupParams: unknown[] = [since, until, PLATFORM_EPISODE_SENTINEL];
      let rollupLaneFilter = "";

      if (lane) {
        rollupParams.push(lane);
        rollupLaneFilter = ` AND lane = $${rollupParams.length}`;
      }

      const rollups = await pool.query<QoeRollupRow>(
        `
          SELECT bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes,
                 rebuffer_count, rebuffer_seconds, failures, completions, mismatches
          FROM qoe_rollup_hour
          WHERE bucket_start >= $1 AND bucket_start < $2 AND episode_id = $3${rollupLaneFilter}
          ORDER BY bucket_start ASC, lane ASC
        `,
        rollupParams,
      );

      const sessionParams: unknown[] = [since, until];
      let sessionLaneFilter = "";

      if (lane) {
        sessionParams.push(lane);
        sessionLaneFilter = ` AND lane = $${sessionParams.length}`;
      }

      const sessions = await pool.query<QoeSessionRow>(
        `
          SELECT id, user_id, episode_id, lane, expected_lane, lane_mismatch, startup_ms,
                 played_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, rendition_height,
                 rendition_switches, failures, completed, occurred_at
          FROM qoe_sessions
          WHERE occurred_at >= $1 AND occurred_at < $2${sessionLaneFilter}
          ORDER BY occurred_at ASC
        `,
        sessionParams,
      );

      return {
        platform: rollups.rows.map(mapRollupRow),
        sessions: sessions.rows.map(mapSessionRow),
      };
    },
    async perEpisodeQoe({ since, until }, episodeIds) {
      const params: unknown[] = [since, until, PLATFORM_EPISODE_SENTINEL];
      let episodeFilter = "";

      if (episodeIds !== undefined) {
        params.push(episodeIds);
        episodeFilter = ` AND episode_id = ANY($${params.length}::text[])`;
      }

      const { rows } = await pool.query<QoeRollupRow>(
        `
          SELECT bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes,
                 rebuffer_count, rebuffer_seconds, failures, completions, mismatches
          FROM qoe_rollup_hour
          WHERE bucket_start >= $1 AND bucket_start < $2 AND episode_id <> $3${episodeFilter}
        `,
        params,
      );

      const totals = new Map<string, QoeEpisodeSummary>();

      for (const bucket of rows.map(mapRollupRow)) {
        const episodeId = bucket.episodeId;

        if (episodeId === null) {
          continue;
        }

        const current =
          totals.get(episodeId) ?? {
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

        current.sessions += bucket.sessions;
        current.deliveredSeconds += bucket.deliveredSeconds;
        current.deliveredBytes += bucket.deliveredBytes;
        current.rebufferCount += bucket.rebufferCount;
        current.rebufferSeconds += bucket.rebufferSeconds;
        current.failures += bucket.failures;
        current.completions += bucket.completions;
        current.mismatches += bucket.mismatches;
        totals.set(episodeId, current);
      }

      return Array.from(totals.values()).sort(compareEpisodeRows);
    },
  };
}

function getQoeRollupStore(): QoeRollupStore {
  if (!globalThis.__okkhorQoeRollupStore) {
    globalThis.__okkhorQoeRollupStore = createStore();
  }

  return globalThis.__okkhorQoeRollupStore;
}

export function getMemoryQoeRollupRepository(): QoeRollupRepository {
  if (!globalThis.__okkhorMemoryQoeRollupRepository) {
    globalThis.__okkhorMemoryQoeRollupRepository = createMemoryQoeRollupRepository();
  }

  return globalThis.__okkhorMemoryQoeRollupRepository;
}

export function getPostgresQoeRollupRepository(): QoeRollupRepository {
  if (!globalThis.__okkhorPostgresQoeRollupRepository) {
    globalThis.__okkhorPostgresQoeRollupRepository = createPostgresQoeRollupRepository(
      getSharedPostgresPool(),
    );
  }

  return globalThis.__okkhorPostgresQoeRollupRepository;
}

type QoeRollupStorageDriver = "auto" | "memory" | "postgres";

function getQoeRollupStorageDriver(): QoeRollupStorageDriver {
  const driver = process.env.QOE_ROLLUP_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getQoeRollupRepository(): QoeRollupRepository {
  const driver = getQoeRollupStorageDriver();

  if (driver === "memory") {
    return getMemoryQoeRollupRepository();
  }

  if (driver === "postgres") {
    return getPostgresQoeRollupRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryQoeRollupRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresQoeRollupRepository();
  }

  throw new Error(
    "QoE rollup storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set QOE_ROLLUP_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

export function resetQoeRollupStoreForTesting(): void {
  globalThis.__okkhorQoeRollupStore = createStore();
  globalThis.__okkhorMemoryQoeRollupRepository = createMemoryQoeRollupRepository();
}
