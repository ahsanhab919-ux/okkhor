import type {
  PlaybackStreamRecord,
  PlaybackStreamRepository,
} from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresPlaybackStreamRow = {
  id: string;
  user_id: string;
  device_id: string | null;
  episode_id: string | null;
  started_at: Date | string;
  last_heartbeat_at: Date | string;
  ended_at: Date | string | null;
};

declare global {
  var __okkhorPostgresPlaybackStreamRepository: PlaybackStreamRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toIsoOptional(value: Date | string | null): string | undefined {
  return value === null || value === undefined ? undefined : toIso(value);
}

function mapStreamRow(row: PostgresPlaybackStreamRow): PlaybackStreamRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceId: row.device_id ?? undefined,
    episodeId: row.episode_id ?? undefined,
    startedAt: toIso(row.started_at),
    lastHeartbeatAt: toIso(row.last_heartbeat_at),
    endedAt: toIsoOptional(row.ended_at),
  };
}

const SELECT_COLUMNS =
  "id, user_id, device_id, episode_id, started_at, last_heartbeat_at, ended_at";

export function getPostgresPlaybackStreamRepository(): PlaybackStreamRepository {
  if (!globalThis.__okkhorPostgresPlaybackStreamRepository) {
    const pool = getSharedPostgresPool();

    globalThis.__okkhorPostgresPlaybackStreamRepository = {
      async createStream(record) {
        await pool.query(
          `
            INSERT INTO playback_streams
              (id, user_id, device_id, episode_id, started_at, last_heartbeat_at, ended_at)
            VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7::timestamptz)
          `,
          [
            record.id,
            record.userId,
            record.deviceId ?? null,
            record.episodeId ?? null,
            record.startedAt,
            record.lastHeartbeatAt,
            record.endedAt ?? null,
          ],
        );
      },
      async getStreamById(id) {
        const result = await pool.query<PostgresPlaybackStreamRow>(
          `SELECT ${SELECT_COLUMNS} FROM playback_streams WHERE id = $1`,
          [id],
        );

        return result.rows[0] ? mapStreamRow(result.rows[0]) : undefined;
      },
      async touchStream(id, at) {
        await pool.query(
          `UPDATE playback_streams SET last_heartbeat_at = $2::timestamptz WHERE id = $1 AND ended_at IS NULL`,
          [id, at],
        );
      },
      async endStream(id, at) {
        const result = await pool.query(
          `UPDATE playback_streams SET ended_at = $2::timestamptz WHERE id = $1 AND ended_at IS NULL`,
          [id, at],
        );

        return (result.rowCount ?? 0) > 0;
      },
      async listActiveStreams(userId, staleBefore) {
        const result = await pool.query<PostgresPlaybackStreamRow>(
          `
            SELECT ${SELECT_COLUMNS}
            FROM playback_streams
            WHERE user_id = $1 AND ended_at IS NULL AND last_heartbeat_at >= $2::timestamptz
            ORDER BY started_at DESC
          `,
          [userId, staleBefore],
        );

        return result.rows.map(mapStreamRow);
      },
      async countActiveStreams(userId, staleBefore) {
        const result = await pool.query<{ count: number }>(
          `
            SELECT COUNT(*)::int AS count
            FROM playback_streams
            WHERE user_id = $1 AND ended_at IS NULL AND last_heartbeat_at >= $2::timestamptz
          `,
          [userId, staleBefore],
        );

        return result.rows[0]?.count ?? 0;
      },
    };
  }

  return globalThis.__okkhorPostgresPlaybackStreamRepository;
}
