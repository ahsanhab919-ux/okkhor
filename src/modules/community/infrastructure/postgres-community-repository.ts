import type { Pool } from "pg";

import { getThreadCursor, trendingCutoffIso } from "@/src/modules/community/domain/community-pagination";
import type {
  CategoryCount,
  CommunityReport,
  CommunityRepository,
  CommunityReply,
  CommunityThread,
  ModerationState,
  RecentReply,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  ThreadSave,
  ThreadVote,
} from "@/src/modules/community/domain/community-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";

/**
 * The derived vote score, shared by every thread-list query. `COALESCE` keeps a vote-less thread at
 * `0` rather than `NULL`, matching the memory store's accumulator.
 */
const THREAD_SCORE_SUBQUERY = `COALESCE((
  SELECT SUM(v.value) FROM community_thread_votes v
  WHERE v.thread_id = t.id
), 0)::int AS score`;

/** The derived visible-reply count, shared by every thread-list query. */
const THREAD_REPLY_COUNT_SUBQUERY = `(
  SELECT COUNT(*) FROM community_replies r
  WHERE r.thread_id = t.id AND r.moderation_state = 'visible'
)::int AS reply_count`;

type PostgresCommunityThreadRow = {
  id: string;
  author_id: string;
  title: string;
  body: string;
  category: string;
  created_at: Date | string;
  updated_at: Date | string;
  moderation_state: string;
  locked: boolean;
  moderated_by: string | null;
  moderated_at: Date | string | null;
  moderation_note: string | null;
  reply_count?: number;
  score?: number;
};

type PostgresCommunityReplyRow = {
  id: string;
  thread_id: string;
  author_id: string;
  body: string;
  created_at: Date | string;
  moderation_state: string;
  moderated_by: string | null;
  moderated_at: Date | string | null;
  moderation_note: string | null;
};

type PostgresCategoryCountRow = {
  category: string;
  count: number;
};

type PostgresCommunityReportRow = {
  id: string;
  reporter_id: string;
  target_type: string;
  target_id: string;
  reason: string;
  detail: string | null;
  status: string;
  created_at: Date | string;
  resolved_by: string | null;
  resolved_at: Date | string | null;
  resolution_note: string | null;
};

type PostgresThreadVoteRow = {
  thread_id: string;
  voter_id: string;
  value: number;
  created_at: Date | string;
  updated_at: Date | string;
};

type PostgresThreadSaveRow = {
  thread_id: string;
  user_id: string;
  saved_at: Date | string;
};

/** The recent-comments join: a reply's columns aliased `reply_*` beside its thread's `thread_*`. */
type PostgresRecentReplyRow = {
  reply_id: string;
  reply_thread_id: string;
  reply_author_id: string;
  reply_body: string;
  reply_created_at: Date | string;
  reply_moderation_state: string;
  reply_moderated_by: string | null;
  reply_moderated_at: Date | string | null;
  reply_moderation_note: string | null;
  thread_id: string;
  thread_author_id: string;
  thread_title: string;
  thread_body: string;
  thread_category: string;
  thread_created_at: Date | string;
  thread_updated_at: Date | string;
  thread_moderation_state: string;
  thread_locked: boolean;
  thread_moderated_by: string | null;
  thread_moderated_at: Date | string | null;
  thread_moderation_note: string | null;
};

declare global {
  var __okkhorPostgresCommunityRepository: CommunityRepository | undefined;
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

function mapThreadRow(row: PostgresCommunityThreadRow): CommunityThread {
  return {
    id: row.id,
    authorId: row.author_id,
    title: row.title,
    body: row.body,
    category: row.category,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
    moderationState: row.moderation_state as ModerationState,
    locked: row.locked,
    moderatedBy: row.moderated_by ?? undefined,
    moderatedAt: toIso(row.moderated_at),
    moderationNote: row.moderation_note ?? undefined,
  };
}

function mapReplyRow(row: PostgresCommunityReplyRow): CommunityReply {
  return {
    id: row.id,
    threadId: row.thread_id,
    authorId: row.author_id,
    body: row.body,
    createdAt: toIsoRequired(row.created_at),
    moderationState: row.moderation_state as ModerationState,
    moderatedBy: row.moderated_by ?? undefined,
    moderatedAt: toIso(row.moderated_at),
    moderationNote: row.moderation_note ?? undefined,
  };
}

function mapReportRow(row: PostgresCommunityReportRow): CommunityReport {
  return {
    id: row.id,
    reporterId: row.reporter_id,
    targetType: row.target_type as ReportTargetType,
    targetId: row.target_id,
    reason: row.reason as ReportReason,
    detail: row.detail ?? undefined,
    status: row.status as ReportStatus,
    createdAt: toIsoRequired(row.created_at),
    resolvedBy: row.resolved_by ?? undefined,
    resolvedAt: toIso(row.resolved_at),
    resolutionNote: row.resolution_note ?? undefined,
  };
}

function mapVoteRow(row: PostgresThreadVoteRow): ThreadVote {
  return {
    threadId: row.thread_id,
    voterId: row.voter_id,
    value: row.value === 1 ? 1 : -1,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapThreadSaveRow(row: PostgresThreadSaveRow): ThreadSave {
  return {
    threadId: row.thread_id,
    userId: row.user_id,
    savedAt: toIsoRequired(row.saved_at),
  };
}

function mapRecentReplyRow(row: PostgresRecentReplyRow): RecentReply {
  return {
    reply: mapReplyRow({
      id: row.reply_id,
      thread_id: row.reply_thread_id,
      author_id: row.reply_author_id,
      body: row.reply_body,
      created_at: row.reply_created_at,
      moderation_state: row.reply_moderation_state,
      moderated_by: row.reply_moderated_by,
      moderated_at: row.reply_moderated_at,
      moderation_note: row.reply_moderation_note,
    }),
    thread: mapThreadRow({
      id: row.thread_id,
      author_id: row.thread_author_id,
      title: row.thread_title,
      body: row.thread_body,
      category: row.thread_category,
      created_at: row.thread_created_at,
      updated_at: row.thread_updated_at,
      moderation_state: row.thread_moderation_state,
      locked: row.thread_locked,
      moderated_by: row.thread_moderated_by,
      moderated_at: row.thread_moderated_at,
      moderation_note: row.thread_moderation_note,
    }),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresCommunityRepository(pool: Pool): CommunityRepository {
  return {
    async listThreads({ limit, cursor, includeHidden = false, sort = "newest" }) {
      const values: unknown[] = [];
      const conditions: string[] = [];

      if (!includeHidden) {
        conditions.push("t.moderation_state = 'visible'");
      }

      // `trending` ranks only within the recent window; `top` ranks all-time (`community-ranking-slice.md` §13).
      if (sort === "trending") {
        values.push(trendingCutoffIso());
        conditions.push(`t.created_at >= $${values.length}`);
      }

      // Only the `newest` sort is keyset-paginated; the score sorts return a bounded leaderboard.
      if (sort === "newest" && cursor) {
        values.push(cursor.createdAt, cursor.id);
        conditions.push(`(t.created_at, t.id) < ($${values.length - 1}, $${values.length})`);
      }

      values.push(limit + 1);

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const orderClause =
        sort === "newest"
          ? "ORDER BY t.created_at DESC, t.id DESC"
          : "ORDER BY score DESC, t.created_at DESC, t.id DESC";

      const result = await pool.query<PostgresCommunityThreadRow>(
        `
          SELECT t.*, ${THREAD_REPLY_COUNT_SUBQUERY}, ${THREAD_SCORE_SUBQUERY}
          FROM community_threads t
          ${whereClause}
          ${orderClause}
          LIMIT $${values.length}
        `,
        values,
      );

      const rows = result.rows;
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];

      return {
        threads: page.map((row) => ({
          ...mapThreadRow(row),
          replyCount: row.reply_count ?? 0,
          score: row.score ?? 0,
        })),
        nextCursor:
          sort === "newest" && rows.length > limit && last
            ? getThreadCursor(mapThreadRow(last))
            : undefined,
      };
    },
    async getThreadById(id) {
      const result = await pool.query<PostgresCommunityThreadRow>(
        "SELECT * FROM community_threads WHERE id = $1 LIMIT 1",
        [id],
      );

      return result.rows[0] ? mapThreadRow(result.rows[0]) : undefined;
    },
    async listThreadsByAuthor(authorId, { limit }) {
      const result = await pool.query<PostgresCommunityThreadRow>(
        `
          SELECT t.*, ${THREAD_REPLY_COUNT_SUBQUERY}, ${THREAD_SCORE_SUBQUERY}
          FROM community_threads t
          WHERE t.author_id = $1 AND t.moderation_state = 'visible'
          ORDER BY t.created_at DESC, t.id DESC
          LIMIT $2
        `,
        [authorId, limit],
      );

      return result.rows.map((row) => ({
        ...mapThreadRow(row),
        replyCount: row.reply_count ?? 0,
        score: row.score ?? 0,
      }));
    },
    async listDistinctCategories() {
      const result = await pool.query<PostgresCategoryCountRow>(
        `
          SELECT category, count(*)::int AS count
          FROM community_threads
          WHERE moderation_state = 'visible'
          GROUP BY category
          ORDER BY count DESC, category ASC
        `,
      );

      return result.rows.map((row): CategoryCount => ({ category: row.category, count: row.count }));
    },
    async listThreadsByCategory(category, { limit, cursor }) {
      const values: unknown[] = [category];
      const conditions = ["t.moderation_state = 'visible'", "t.category = $1"];

      if (cursor) {
        values.push(cursor.createdAt, cursor.id);
        conditions.push(`(t.created_at, t.id) < ($${values.length - 1}, $${values.length})`);
      }

      values.push(limit + 1);

      const result = await pool.query<PostgresCommunityThreadRow>(
        `
          SELECT t.*, ${THREAD_REPLY_COUNT_SUBQUERY}, ${THREAD_SCORE_SUBQUERY}
          FROM community_threads t
          WHERE ${conditions.join(" AND ")}
          ORDER BY t.created_at DESC, t.id DESC
          LIMIT $${values.length}
        `,
        values,
      );

      const rows = result.rows;
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];

      return {
        threads: page.map((row) => ({
          ...mapThreadRow(row),
          replyCount: row.reply_count ?? 0,
          score: row.score ?? 0,
        })),
        nextCursor: rows.length > limit && last ? getThreadCursor(mapThreadRow(last)) : undefined,
      };
    },
    async createThread(thread) {
      await pool.query(
        `
          INSERT INTO community_threads (
            id, author_id, title, body, category, created_at, updated_at,
            moderation_state, locked, moderated_by, moderated_at, moderation_note
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          ON CONFLICT (id) DO UPDATE SET
            author_id = EXCLUDED.author_id,
            title = EXCLUDED.title,
            body = EXCLUDED.body,
            category = EXCLUDED.category,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at,
            moderation_state = EXCLUDED.moderation_state,
            locked = EXCLUDED.locked,
            moderated_by = EXCLUDED.moderated_by,
            moderated_at = EXCLUDED.moderated_at,
            moderation_note = EXCLUDED.moderation_note
        `,
        [
          thread.id,
          thread.authorId,
          thread.title,
          thread.body,
          thread.category,
          thread.createdAt,
          thread.updatedAt,
          thread.moderationState,
          thread.locked,
          thread.moderatedBy ?? null,
          thread.moderatedAt ?? null,
          thread.moderationNote ?? null,
        ],
      );
    },
    async listRepliesByThreadId(threadId, { includeHidden = false } = {}) {
      const visibilityClause = includeHidden ? "" : "AND moderation_state = 'visible'";

      const result = await pool.query<PostgresCommunityReplyRow>(
        `SELECT * FROM community_replies WHERE thread_id = $1 ${visibilityClause} ORDER BY created_at ASC, id ASC`,
        [threadId],
      );

      return result.rows.map(mapReplyRow);
    },
    async createReply(reply, event) {
      await withTransaction(async (client) => {
        await client.query(
          `
            INSERT INTO community_replies (id, thread_id, author_id, body, created_at, moderation_state)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (id) DO UPDATE SET
              thread_id = EXCLUDED.thread_id,
              author_id = EXCLUDED.author_id,
              body = EXCLUDED.body,
              created_at = EXCLUDED.created_at,
              moderation_state = EXCLUDED.moderation_state
          `,
          [reply.id, reply.threadId, reply.authorId, reply.body, reply.createdAt, reply.moderationState],
        );

        if (event) {
          await appendOutboxEvent(client, event);
        }
      });
    },
    async getReplyById(id) {
      const result = await pool.query<PostgresCommunityReplyRow>(
        "SELECT * FROM community_replies WHERE id = $1 LIMIT 1",
        [id],
      );

      return result.rows[0] ? mapReplyRow(result.rows[0]) : undefined;
    },
    async updateThreadModeration(thread, event) {
      await withTransaction(async (client) => {
        await client.query(
          `
            UPDATE community_threads SET
              moderation_state = $2,
              locked = $3,
              moderated_by = $4,
              moderated_at = $5,
              moderation_note = $6
            WHERE id = $1
          `,
          [
            thread.id,
            thread.moderationState,
            thread.locked,
            thread.moderatedBy ?? null,
            thread.moderatedAt ?? null,
            thread.moderationNote ?? null,
          ],
        );

        if (event) {
          await appendOutboxEvent(client, event);
        }
      });
    },
    async updateReplyModeration(reply, event) {
      await withTransaction(async (client) => {
        await client.query(
          `
            UPDATE community_replies SET
              moderation_state = $2,
              moderated_by = $3,
              moderated_at = $4,
              moderation_note = $5
            WHERE id = $1
          `,
          [
            reply.id,
            reply.moderationState,
            reply.moderatedBy ?? null,
            reply.moderatedAt ?? null,
            reply.moderationNote ?? null,
          ],
        );

        if (event) {
          await appendOutboxEvent(client, event);
        }
      });
    },
    async createReport(report) {
      await pool.query(
        `
          INSERT INTO community_reports (
            id, reporter_id, target_type, target_id, reason, detail, status, created_at,
            resolved_by, resolved_at, resolution_note
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING
        `,
        [
          report.id,
          report.reporterId,
          report.targetType,
          report.targetId,
          report.reason,
          report.detail ?? null,
          report.status,
          report.createdAt,
          report.resolvedBy ?? null,
          report.resolvedAt ?? null,
          report.resolutionNote ?? null,
        ],
      );

      // Read back the stored row so a duplicate report returns the pre-existing one, not the input.
      const result = await pool.query<PostgresCommunityReportRow>(
        `
          SELECT * FROM community_reports
          WHERE reporter_id = $1 AND target_type = $2 AND target_id = $3
          LIMIT 1
        `,
        [report.reporterId, report.targetType, report.targetId],
      );

      return mapReportRow(result.rows[0]);
    },
    async getReportById(id) {
      const result = await pool.query<PostgresCommunityReportRow>(
        "SELECT * FROM community_reports WHERE id = $1 LIMIT 1",
        [id],
      );

      return result.rows[0] ? mapReportRow(result.rows[0]) : undefined;
    },
    async listReports({ status, limit }) {
      const values: unknown[] = [];
      const conditions: string[] = [];

      if (status !== undefined) {
        values.push(status);
        conditions.push(`status = $${values.length}`);
      }

      values.push(limit);

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      const result = await pool.query<PostgresCommunityReportRow>(
        `
          SELECT * FROM community_reports
          ${whereClause}
          ORDER BY created_at DESC, id DESC
          LIMIT $${values.length}
        `,
        values,
      );

      return result.rows.map(mapReportRow);
    },
    async updateReport(report, event) {
      await withTransaction(async (client) => {
        await client.query(
          `
            UPDATE community_reports SET
              status = $2,
              resolved_by = $3,
              resolved_at = $4,
              resolution_note = $5
            WHERE id = $1
          `,
          [
            report.id,
            report.status,
            report.resolvedBy ?? null,
            report.resolvedAt ?? null,
            report.resolutionNote ?? null,
          ],
        );

        if (event) {
          await appendOutboxEvent(client, event);
        }
      });
    },
    async setThreadVote(vote) {
      await pool.query(
        `
          INSERT INTO community_thread_votes (thread_id, voter_id, value, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (thread_id, voter_id) DO UPDATE SET
            value = EXCLUDED.value,
            updated_at = EXCLUDED.updated_at
        `,
        [vote.threadId, vote.voterId, vote.value, vote.createdAt, vote.updatedAt],
      );
    },
    async clearThreadVote(threadId, voterId) {
      await pool.query("DELETE FROM community_thread_votes WHERE thread_id = $1 AND voter_id = $2", [
        threadId,
        voterId,
      ]);
    },
    async getThreadScore(threadId) {
      const result = await pool.query<{ score: number }>(
        "SELECT COALESCE(SUM(value), 0)::int AS score FROM community_thread_votes WHERE thread_id = $1",
        [threadId],
      );

      return result.rows[0]?.score ?? 0;
    },
    async listThreadVotesByVoter(voterId, threadIds) {
      if (threadIds.length === 0) {
        return [];
      }

      const result = await pool.query<PostgresThreadVoteRow>(
        "SELECT * FROM community_thread_votes WHERE voter_id = $1 AND thread_id = ANY($2::text[])",
        [voterId, threadIds],
      );

      return result.rows.map(mapVoteRow);
    },
    async listRecentReplies(limit) {
      const result = await pool.query<PostgresRecentReplyRow>(
        `
          SELECT
            r.id AS reply_id,
            r.thread_id AS reply_thread_id,
            r.author_id AS reply_author_id,
            r.body AS reply_body,
            r.created_at AS reply_created_at,
            r.moderation_state AS reply_moderation_state,
            r.moderated_by AS reply_moderated_by,
            r.moderated_at AS reply_moderated_at,
            r.moderation_note AS reply_moderation_note,
            t.id AS thread_id,
            t.author_id AS thread_author_id,
            t.title AS thread_title,
            t.body AS thread_body,
            t.category AS thread_category,
            t.created_at AS thread_created_at,
            t.updated_at AS thread_updated_at,
            t.moderation_state AS thread_moderation_state,
            t.locked AS thread_locked,
            t.moderated_by AS thread_moderated_by,
            t.moderated_at AS thread_moderated_at,
            t.moderation_note AS thread_moderation_note
          FROM community_replies r
          JOIN community_threads t ON t.id = r.thread_id
          WHERE r.moderation_state = 'visible' AND t.moderation_state = 'visible'
          ORDER BY r.created_at DESC, r.id DESC
          LIMIT $1
        `,
        [limit],
      );

      return result.rows.map(mapRecentReplyRow);
    },
    async setThreadSave(save) {
      await pool.query(
        `
          INSERT INTO community_thread_saves (thread_id, user_id, saved_at)
          VALUES ($1, $2, $3)
          ON CONFLICT (thread_id, user_id) DO NOTHING
        `,
        [save.threadId, save.userId, save.savedAt],
      );
    },
    async clearThreadSave(threadId, userId) {
      await pool.query("DELETE FROM community_thread_saves WHERE thread_id = $1 AND user_id = $2", [
        threadId,
        userId,
      ]);
    },
    async listThreadSavesByUser(userId, threadIds) {
      if (threadIds.length === 0) {
        return [];
      }

      const result = await pool.query<PostgresThreadSaveRow>(
        "SELECT * FROM community_thread_saves WHERE user_id = $1 AND thread_id = ANY($2::text[])",
        [userId, threadIds],
      );

      return result.rows.map(mapThreadSaveRow);
    },
    async listThreadsSavedByUser(userId, { limit }) {
      const result = await pool.query<PostgresCommunityThreadRow>(
        `
          SELECT t.*, ${THREAD_REPLY_COUNT_SUBQUERY}, ${THREAD_SCORE_SUBQUERY}
          FROM community_thread_saves s
          JOIN community_threads t ON t.id = s.thread_id
          WHERE s.user_id = $1 AND t.moderation_state = 'visible'
          ORDER BY s.saved_at DESC, s.thread_id DESC
          LIMIT $2
        `,
        [userId, limit],
      );

      return result.rows.map((row) => ({
        ...mapThreadRow(row),
        replyCount: row.reply_count ?? 0,
        score: row.score ?? 0,
      }));
    },
  };
}

export function getPostgresCommunityRepository(): CommunityRepository {
  if (!globalThis.__okkhorPostgresCommunityRepository) {
    globalThis.__okkhorPostgresCommunityRepository = createPostgresCommunityRepository(getPool());
  }

  return globalThis.__okkhorPostgresCommunityRepository;
}
