import type { Pool } from "pg";

import type {
  AnalyticsEvent,
  AnalyticsEventName,
  AnalyticsRepository,
} from "@/src/modules/analytics/domain/analytics-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresAnalyticsEventRow = {
  id: string;
  name: string;
  user_id: string | null;
  episode_id: string | null;
  session_id: string;
  properties: Record<string, unknown> | null;
  occurred_at: Date | string;
};

declare global {
  var __okkhorPostgresAnalyticsRepository: AnalyticsRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapEventRow(row: PostgresAnalyticsEventRow): AnalyticsEvent {
  return {
    id: row.id,
    name: row.name as AnalyticsEventName,
    userId: row.user_id,
    episodeId: row.episode_id,
    sessionId: row.session_id,
    properties: row.properties ?? {},
    occurredAt: toIsoRequired(row.occurred_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresAnalyticsRepository(pool: Pool): AnalyticsRepository {
  return {
    async recordEvent(event) {
      await pool.query(
        `
          INSERT INTO analytics_events (id, name, user_id, episode_id, session_id, properties, occurred_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `,
        [
          event.id,
          event.name,
          event.userId,
          event.episodeId,
          event.sessionId,
          JSON.stringify(event.properties),
          event.occurredAt,
        ],
      );

      return event;
    },
    async countEventsByName({ since, until, episodeIds }) {
      const scoped = episodeIds !== undefined;
      const params: unknown[] = scoped ? [since, until, episodeIds] : [since, until];
      const episodeFilter = scoped ? " AND episode_id = ANY($3::text[])" : "";
      const result = await pool.query<{ name: string; count: string }>(
        `
          SELECT name, COUNT(*)::text AS count
          FROM analytics_events
          WHERE occurred_at >= $1 AND occurred_at < $2${episodeFilter}
          GROUP BY name
          ORDER BY COUNT(*) DESC, name ASC
        `,
        params,
      );

      return result.rows.map((row) => ({ name: row.name as AnalyticsEventName, count: Number(row.count) }));
    },
    async countDistinctSessions({ since, until, episodeIds }) {
      const scoped = episodeIds !== undefined;
      const params: unknown[] = scoped ? [since, until, episodeIds] : [since, until];
      const episodeFilter = scoped ? " AND episode_id = ANY($3::text[])" : "";
      const result = await pool.query<{ count: string }>(
        `
          SELECT COUNT(DISTINCT session_id)::text AS count
          FROM analytics_events
          WHERE occurred_at >= $1 AND occurred_at < $2${episodeFilter}
        `,
        params,
      );

      return Number(result.rows[0]?.count ?? 0);
    },
  };
}

export function getPostgresAnalyticsRepository(): AnalyticsRepository {
  if (!globalThis.__okkhorPostgresAnalyticsRepository) {
    globalThis.__okkhorPostgresAnalyticsRepository = createPostgresAnalyticsRepository(getPool());
  }

  return globalThis.__okkhorPostgresAnalyticsRepository;
}
