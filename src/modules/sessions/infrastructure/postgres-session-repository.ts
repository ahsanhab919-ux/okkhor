import type { Pool } from "pg";

import type {
  JournalClubSession,
  SessionRepository,
  SessionRsvp,
  SessionStatus,
  SessionSummary,
} from "@/src/modules/sessions/domain/session-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";

type PostgresSessionRow = {
  id: string;
  host_id: string;
  research_item_id: string;
  title: string;
  description: string;
  scheduled_at: Date | string;
  duration_minutes: number;
  location: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
  cancelled_at: Date | string | null;
};

type PostgresSessionSummaryRow = PostgresSessionRow & {
  going_count: string;
};

type PostgresRsvpRow = {
  id: string;
  session_id: string;
  member_id: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
};

declare global {
  var __okkhorPostgresSessionRepository: SessionRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSessionRow(row: PostgresSessionRow): JournalClubSession {
  return {
    id: row.id,
    hostId: row.host_id,
    researchItemId: row.research_item_id,
    title: row.title,
    description: row.description,
    scheduledAt: toIsoRequired(row.scheduled_at),
    durationMinutes: row.duration_minutes,
    location: row.location,
    status: row.status as SessionStatus,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
    cancelledAt: toIso(row.cancelled_at),
  };
}

function mapRsvpRow(row: PostgresRsvpRow): SessionRsvp {
  return {
    id: row.id,
    sessionId: row.session_id,
    memberId: row.member_id,
    status: row.status as SessionRsvp["status"],
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

const SESSION_COLUMNS =
  "id, host_id, research_item_id, title, description, scheduled_at, duration_minutes, location, status, created_at, updated_at, cancelled_at";

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresSessionRepository(pool: Pool): SessionRepository {
  return {
    async createSession(session) {
      await pool.query(
        `
          INSERT INTO journal_club_sessions (${SESSION_COLUMNS})
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        `,
        [
          session.id,
          session.hostId,
          session.researchItemId,
          session.title,
          session.description,
          session.scheduledAt,
          session.durationMinutes,
          session.location,
          session.status,
          session.createdAt,
          session.updatedAt,
          session.cancelledAt ?? null,
        ],
      );
    },
    async updateSession(session, event) {
      return withTransaction(async (client) => {
        // Compare-and-set on `status = 'scheduled'`: a concurrent cancellation makes this match no
        // row, so a stale edit cannot resurrect the cancelled session — and a losing cancel writes
        // no duplicate event.
        const result = await client.query(
          `
            UPDATE journal_club_sessions
            SET title = $2, description = $3, scheduled_at = $4, duration_minutes = $5, location = $6,
                status = $7, updated_at = $8, cancelled_at = $9
            WHERE id = $1 AND status = 'scheduled'
          `,
          [
            session.id,
            session.title,
            session.description,
            session.scheduledAt,
            session.durationMinutes,
            session.location,
            session.status,
            session.updatedAt,
            session.cancelledAt ?? null,
          ],
        );

        if (result.rowCount === 0) {
          return false;
        }

        if (event) {
          await appendOutboxEvent(client, event);
        }

        return true;
      });
    },
    async listSessions({ limit }): Promise<SessionSummary[]> {
      const result = await pool.query<PostgresSessionSummaryRow>(
        `
          SELECT s.${SESSION_COLUMNS.split(", ").join(", s.")},
            COUNT(r.member_id) FILTER (WHERE r.status = 'going') AS going_count
          FROM journal_club_sessions s
          LEFT JOIN session_rsvps r ON r.session_id = s.id
          GROUP BY s.id
          ORDER BY s.scheduled_at ASC, s.id ASC
          LIMIT $1
        `,
        [limit],
      );

      return result.rows.map((row) => ({
        ...mapSessionRow(row),
        goingCount: Number(row.going_count),
      }));
    },
    async getSessionById(id) {
      const result = await pool.query<PostgresSessionRow>(
        `SELECT ${SESSION_COLUMNS} FROM journal_club_sessions WHERE id = $1 LIMIT 1`,
        [id],
      );

      return result.rows[0] ? mapSessionRow(result.rows[0]) : undefined;
    },
    async getRsvpBySessionAndMember(sessionId, memberId) {
      const result = await pool.query<PostgresRsvpRow>(
        `
          SELECT id, session_id, member_id, status, created_at, updated_at
          FROM session_rsvps
          WHERE session_id = $1 AND member_id = $2
          LIMIT 1
        `,
        [sessionId, memberId],
      );

      return result.rows[0] ? mapRsvpRow(result.rows[0]) : undefined;
    },
    async upsertRsvp(rsvp, event) {
      return withTransaction(async (client) => {
        const result = await client.query<PostgresRsvpRow>(
          `
            INSERT INTO session_rsvps (id, session_id, member_id, status, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (session_id, member_id)
            DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at
            RETURNING id, session_id, member_id, status, created_at, updated_at
          `,
          [rsvp.id, rsvp.sessionId, rsvp.memberId, rsvp.status, rsvp.createdAt, rsvp.updatedAt],
        );

        if (event) {
          await appendOutboxEvent(client, event);
        }

        return result.rows[0] ? mapRsvpRow(result.rows[0]) : rsvp;
      });
    },
    async listRsvpsBySessionId(sessionId) {
      const result = await pool.query<PostgresRsvpRow>(
        `
          SELECT id, session_id, member_id, status, created_at, updated_at
          FROM session_rsvps
          WHERE session_id = $1
        `,
        [sessionId],
      );

      return result.rows.map(mapRsvpRow);
    },
  };
}

export function getPostgresSessionRepository(): SessionRepository {
  if (!globalThis.__okkhorPostgresSessionRepository) {
    globalThis.__okkhorPostgresSessionRepository = createPostgresSessionRepository(getPool());
  }

  return globalThis.__okkhorPostgresSessionRepository;
}
