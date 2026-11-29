import { Pool } from "pg";

import type { FeedbackCategory, FeedbackRepository, FeedbackSubmission } from "@/src/modules/feedback/domain/feedback-types";
import { getPostgresPoolConfig } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresFeedbackSubmissionRow = {
  id: string;
  author_id: string;
  category: FeedbackCategory;
  message: string;
  contact_email: string | null;
  created_at: string;
};

declare global {
  var __okkhorFeedbackPool: Pool | undefined;
  var __okkhorPostgresFeedbackRepository: FeedbackRepository | undefined;
}

function mapSubmissionRow(row: PostgresFeedbackSubmissionRow): FeedbackSubmission {
  return {
    id: row.id,
    authorId: row.author_id,
    category: row.category,
    message: row.message,
    contactEmail: row.contact_email ?? undefined,
    createdAt: row.created_at,
  };
}

function getPool() {
  if (!globalThis.__okkhorFeedbackPool) {
    globalThis.__okkhorFeedbackPool = new Pool(getPostgresPoolConfig());
  }

  return globalThis.__okkhorFeedbackPool;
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
