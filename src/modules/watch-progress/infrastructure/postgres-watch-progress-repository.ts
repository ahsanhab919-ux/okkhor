import type { Pool } from "pg";

import type {
  MostWatchedEpisodeStat,
  WatchProgressRecord,
  WatchProgressRepository,
  WatchRetentionCohort,
} from "@/src/modules/watch-progress/domain/watch-progress-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresWatchProgressRow = {
  user_id: string;
  episode_id: string;
  position_seconds: number;
  completed_at: Date | string | null;
  updated_at: Date | string;
};

type PostgresSummaryRow = {
  watch_seconds: string | number;
  total_records: string | number;
  completed_records: string | number;
  active_users: string | number;
};

type PostgresSeriesRow = {
  bucket: Date | string;
  records: number;
  completions: number;
};

type PostgresRetentionRow = {
  week_start: Date | string;
  users: number;
  w1: number;
  w2: number;
  w3: number;
  w4: number;
};

declare global {
  var __okkhorPostgresWatchProgressRepository: WatchProgressRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toIsoOptional(value: Date | string | null): string | undefined {
  return value === null || value === undefined ? undefined : toIso(value);
}

function mapProgressRow(row: PostgresWatchProgressRow): WatchProgressRecord {
  return {
    userId: row.user_id,
    episodeId: row.episode_id,
    positionSeconds: row.position_seconds,
    completedAt: toIsoOptional(row.completed_at),
    updatedAt: toIso(row.updated_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function toPercent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

function createPostgresWatchProgressRepository(pool: Pool): WatchProgressRepository {
  return {
    async getProgress(userId, episodeId) {
      const result = await pool.query<PostgresWatchProgressRow>(
        `
          SELECT user_id, episode_id, position_seconds, completed_at, updated_at
          FROM watch_progress
          WHERE user_id = $1 AND episode_id = $2
          LIMIT 1
        `,
        [userId, episodeId],
      );

      return result.rows[0] ? mapProgressRow(result.rows[0]) : undefined;
    },
    async saveProgress(record) {
      const result = await pool.query<PostgresWatchProgressRow>(
        `
          INSERT INTO watch_progress (user_id, episode_id, position_seconds, completed_at, updated_at)
          VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz)
          ON CONFLICT (user_id, episode_id) DO UPDATE SET
            position_seconds = EXCLUDED.position_seconds,
            completed_at = COALESCE(EXCLUDED.completed_at, watch_progress.completed_at),
            updated_at = EXCLUDED.updated_at
          RETURNING user_id, episode_id, position_seconds, completed_at, updated_at
        `,
        [
          record.userId,
          record.episodeId,
          record.positionSeconds,
          record.completedAt ?? null,
          record.updatedAt,
        ],
      );

      return mapProgressRow(result.rows[0]);
    },
    async listResumable(userId, { limit }) {
      const result = await pool.query<PostgresWatchProgressRow>(
        `
          SELECT user_id, episode_id, position_seconds, completed_at, updated_at
          FROM watch_progress
          WHERE user_id = $1 AND completed_at IS NULL
          ORDER BY updated_at DESC, episode_id DESC
          LIMIT $2
        `,
        [userId, limit],
      );

      return result.rows.map(mapProgressRow);
    },
    async listHistory(userId, { limit }) {
      const result = await pool.query<PostgresWatchProgressRow>(
        `
          SELECT user_id, episode_id, position_seconds, completed_at, updated_at
          FROM watch_progress
          WHERE user_id = $1
          ORDER BY updated_at DESC, episode_id DESC
          LIMIT $2
        `,
        [userId, limit],
      );

      return result.rows.map(mapProgressRow);
    },
    async removeProgressByEpisodeIds(userId, episodeIds) {
      if (episodeIds.length === 0) {
        return 0;
      }

      const result = await pool.query(
        "DELETE FROM watch_progress WHERE user_id = $1 AND episode_id = ANY($2::uuid[])",
        [userId, episodeIds],
      );

      return result.rowCount ?? 0;
    },
    async clearProgress(userId) {
      const result = await pool.query("DELETE FROM watch_progress WHERE user_id = $1", [userId]);

      return result.rowCount ?? 0;
    },
    async summarizeRange({ since, bucket, episodeIds }) {
      const scoped = episodeIds !== undefined;
      const seriesParams: unknown[] = scoped ? [bucket, since, episodeIds] : [bucket, since];
      const totalsParams: unknown[] = scoped ? [since, episodeIds] : [since];
      const episodeFilter = scoped ? " AND episode_id = ANY($3::uuid[])" : "";

      const series = await pool.query<PostgresSeriesRow>(
        `
          SELECT date_trunc($1, updated_at) AS bucket,
                 COUNT(*)::int AS records,
                 COUNT(completed_at)::int AS completions
          FROM watch_progress
          WHERE updated_at >= $2::timestamptz${episodeFilter}
          GROUP BY 1
          ORDER BY 1
        `,
        seriesParams,
      );

      const totalsEpisodeFilter = scoped ? " AND episode_id = ANY($2::uuid[])" : "";

      const totals = await pool.query<PostgresSummaryRow>(
        `
          SELECT COALESCE(SUM(position_seconds), 0)::bigint AS watch_seconds,
                 COUNT(*)::int AS total_records,
                 COUNT(completed_at)::int AS completed_records,
                 COUNT(DISTINCT user_id)::int AS active_users
          FROM watch_progress
          WHERE updated_at >= $1::timestamptz${totalsEpisodeFilter}
        `,
        totalsParams,
      );

      const row = totals.rows[0];

      return {
        watchSeconds: Number(row?.watch_seconds ?? 0),
        totalRecords: Number(row?.total_records ?? 0),
        completedRecords: Number(row?.completed_records ?? 0),
        activeUsers: Number(row?.active_users ?? 0),
        series: series.rows.map((entry) => ({
          bucket: toIso(entry.bucket),
          records: entry.records,
          completions: entry.completions,
        })),
      };
    },
    async listRetentionCohorts({ limit, episodeIds }) {
      const scoped = episodeIds !== undefined;
      const episodeFilter = scoped ? " WHERE episode_id = ANY($2::uuid[])" : "";
      const params: unknown[] = scoped ? [limit, episodeIds] : [limit];

      const result = await pool.query<PostgresRetentionRow>(
        `
          WITH first_watch AS (
            SELECT user_id, date_trunc('week', MIN(updated_at)) AS cohort_week
            FROM watch_progress${episodeFilter}
            GROUP BY user_id
          ),
          activity AS (
            SELECT DISTINCT user_id, date_trunc('week', updated_at) AS active_week
            FROM watch_progress${episodeFilter}
          )
          SELECT
            f.cohort_week AS week_start,
            COUNT(DISTINCT f.user_id)::int AS users,
            COUNT(DISTINCT CASE WHEN a.active_week = f.cohort_week THEN a.user_id END)::int AS w1,
            COUNT(DISTINCT CASE WHEN a.active_week = f.cohort_week + interval '7 days' THEN a.user_id END)::int AS w2,
            COUNT(DISTINCT CASE WHEN a.active_week = f.cohort_week + interval '14 days' THEN a.user_id END)::int AS w3,
            COUNT(DISTINCT CASE WHEN a.active_week = f.cohort_week + interval '21 days' THEN a.user_id END)::int AS w4
          FROM first_watch f
          LEFT JOIN activity a ON a.user_id = f.user_id
          GROUP BY f.cohort_week
          ORDER BY f.cohort_week DESC
          LIMIT $1
        `,
        params,
      );

      return result.rows.map((row) => ({
        weekStart: toIso(row.week_start),
        users: row.users,
        retention: [
          toPercent(row.w1, row.users),
          toPercent(row.w2, row.users),
          toPercent(row.w3, row.users),
          toPercent(row.w4, row.users),
        ] as WatchRetentionCohort["retention"],
      }));
    },
    async listMostWatched({ limit, windowDays }): Promise<MostWatchedEpisodeStat[]> {
      const result = await pool.query<{
        episode_id: string;
        unique_viewers: number;
        completions: number;
        total_watch_seconds: string;
      }>(
        `
          SELECT episode_id,
                 COUNT(DISTINCT user_id)::int AS unique_viewers,
                 COUNT(completed_at)::int AS completions,
                 COALESCE(SUM(position_seconds), 0)::bigint AS total_watch_seconds
          FROM watch_progress
          WHERE updated_at >= now() - ($1::int * INTERVAL '1 day')
          GROUP BY episode_id
          ORDER BY unique_viewers DESC, completions DESC, total_watch_seconds DESC, episode_id ASC
          LIMIT $2
        `,
        [windowDays, limit],
      );

      return result.rows.map((row) => ({
        episodeId: row.episode_id,
        uniqueViewers: row.unique_viewers,
        completions: row.completions,
        totalWatchSeconds: Number(row.total_watch_seconds),
      }));
    },
  };
}

export function getPostgresWatchProgressRepository(): WatchProgressRepository {
  if (!globalThis.__okkhorPostgresWatchProgressRepository) {
    globalThis.__okkhorPostgresWatchProgressRepository = createPostgresWatchProgressRepository(
      getPool(),
    );
  }

  return globalThis.__okkhorPostgresWatchProgressRepository;
}
