import type { Pool } from "pg";

import type { FeedbackCategory, FeedbackRepository, FeedbackSubmission } from "@/src/modules/feedback/domain/feedback-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresFeedbackSubmissionRow = {
  id: string;
  author_id: string;
  category: FeedbackCategory;
  message: string;
  contact_email: string | null;
  created_at: Date | string;
};

declare global {
  var __okkhorPostgresFeedbackRepository: FeedbackRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSubmissionRow(row: PostgresFeedbackSubmissionRow): FeedbackSubmission {
  return {
    id: row.id,
    authorId: row.author_id,
    category: row.category,
    message: row.message,
    contactEmail: row.contact_email ?? undefined,
    createdAt: toIsoRequired(row.created_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresFeedbackRepository(pool: Pool): FeedbackRepository {
  return {
    async createSubmission(submission) {
      const result = await pool.query<PostgresFeedbackSubmissionRow>(
        `
          INSERT INTO feedback_submissions (id, author_id, category, message, contact_email, created_at)
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id, author_id, category, message, contact_email, created_at
        `,
        [
          submission.id,
          submission.authorId,
          submission.category,
          submission.message,
          submission.contactEmail ?? null,
          submission.createdAt,
        ],
      );

      return result.rows[0] ? mapSubmissionRow(result.rows[0]) : submission;
    },
  };
}

export function getPostgresFeedbackRepository(): FeedbackRepository {
  if (!globalThis.__okkhorPostgresFeedbackRepository) {
    globalThis.__okkhorPostgresFeedbackRepository = createPostgresFeedbackRepository(getPool());
  }

  return globalThis.__okkhorPostgresFeedbackRepository;
}
