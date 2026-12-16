import type { Pool } from "pg";

import type {
  ScholarVerification,
  VerificationDegree,
  VerificationAffiliation,
  VerificationRepository,
  VerificationStatus,
  VerificationStatusCount,
} from "@/src/modules/verification/domain/verification-types";
import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresVerificationRow = {
  id: string;
  applicant_id: string;
  status: string;
  display_name: string;
  degrees: VerificationDegree[];
  affiliations: VerificationAffiliation[];
  portfolio: string;
  specializations: string[];
  languages: string[];
  review_note: string | null;
  reviewed_by: string | null;
  submitted_at: Date | string | null;
  reviewed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

declare global {
  var __okkhorPostgresVerificationRepository: VerificationRepository | undefined;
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

function mapVerificationRow(row: PostgresVerificationRow): ScholarVerification {
  return {
    id: row.id,
    applicantId: row.applicant_id,
    status: row.status as VerificationStatus,
    displayName: row.display_name,
    degrees: row.degrees,
    affiliations: row.affiliations,
    portfolio: row.portfolio,
    specializations: row.specializations,
    languages: row.languages,
    reviewNote: row.review_note || undefined,
    reviewedBy: row.reviewed_by || undefined,
    submittedAt: toIso(row.submitted_at),
    reviewedAt: toIso(row.reviewed_at),
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

/**
 * Ceiling for the review queue. The console renders a screen of applications, and its status tally
 * now comes from `countByStatus` rather than the list, so a limit can no longer understate a figure
 * (audit D7).
 */
const APPLICATION_LIST_LIMIT = 200;

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresVerificationRepository(pool: Pool): VerificationRepository {
  return {
    async getByApplicantId(applicantId) {
      const result = await pool.query<PostgresVerificationRow>(
        "SELECT * FROM scholar_verifications WHERE applicant_id = $1 LIMIT 1",
        [applicantId],
      );

      return result.rows[0] ? mapVerificationRow(result.rows[0]) : undefined;
    },
    async getById(id) {
      const result = await pool.query<PostgresVerificationRow>(
        "SELECT * FROM scholar_verifications WHERE id = $1 LIMIT 1",
        [id],
      );

      return result.rows[0] ? mapVerificationRow(result.rows[0]) : undefined;
    },
    async listByStatus(status) {
      const result = status
        ? await pool.query<PostgresVerificationRow>(
            "SELECT * FROM scholar_verifications WHERE status = $1 ORDER BY updated_at DESC, id DESC LIMIT $2",
            [status, APPLICATION_LIST_LIMIT],
          )
        : await pool.query<PostgresVerificationRow>(
            "SELECT * FROM scholar_verifications ORDER BY updated_at DESC, id DESC LIMIT $1",
            [APPLICATION_LIST_LIMIT],
          );

      return result.rows.map(mapVerificationRow);
    },
    async countByStatus() {
      const result = await pool.query<{ status: string; count: string }>(
        "SELECT status, COUNT(*)::text AS count FROM scholar_verifications GROUP BY status",
      );

      return result.rows.map(
        (row): VerificationStatusCount => ({
          status: row.status as VerificationStatus,
          count: Number(row.count),
        }),
      );
    },
    async create(verification) {
      await pool.query(
        `
          INSERT INTO scholar_verifications (
            id,
            applicant_id,
            status,
            display_name,
            degrees,
            affiliations,
            portfolio,
            specializations,
            languages,
            review_note,
            reviewed_by,
            submitted_at,
            reviewed_at,
            created_at,
            updated_at
          ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14, $15)
          ON CONFLICT (id) DO UPDATE SET
            applicant_id = EXCLUDED.applicant_id,
            status = EXCLUDED.status,
            display_name = EXCLUDED.display_name,
            degrees = EXCLUDED.degrees,
            affiliations = EXCLUDED.affiliations,
            portfolio = EXCLUDED.portfolio,
            specializations = EXCLUDED.specializations,
            languages = EXCLUDED.languages,
            review_note = EXCLUDED.review_note,
            reviewed_by = EXCLUDED.reviewed_by,
            submitted_at = EXCLUDED.submitted_at,
            reviewed_at = EXCLUDED.reviewed_at,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at
        `,
        [
          verification.id,
          verification.applicantId,
          verification.status,
          verification.displayName,
          JSON.stringify(verification.degrees),
          JSON.stringify(verification.affiliations),
          verification.portfolio,
          JSON.stringify(verification.specializations),
          JSON.stringify(verification.languages),
          verification.reviewNote ?? null,
          verification.reviewedBy ?? null,
          verification.submittedAt ?? null,
          verification.reviewedAt ?? null,
          verification.createdAt,
          verification.updatedAt,
        ],
      );
    },
    async updateIfUnchanged(verification, expectedUpdatedAt, event) {
      return withTransaction(async (client) => {
        const result = await client.query(
          `
            UPDATE scholar_verifications
            SET applicant_id = $2,
                status = $3,
                display_name = $4,
                degrees = $5::jsonb,
                affiliations = $6::jsonb,
                portfolio = $7,
                specializations = $8::jsonb,
                languages = $9::jsonb,
                review_note = $10,
                reviewed_by = $11,
                submitted_at = $12,
                reviewed_at = $13,
                created_at = $14,
                updated_at = $15
            WHERE id = $1 AND updated_at = $16
          `,
          [
            verification.id,
            verification.applicantId,
            verification.status,
            verification.displayName,
            JSON.stringify(verification.degrees),
            JSON.stringify(verification.affiliations),
            verification.portfolio,
            JSON.stringify(verification.specializations),
            JSON.stringify(verification.languages),
            verification.reviewNote ?? null,
            verification.reviewedBy ?? null,
            verification.submittedAt ?? null,
            verification.reviewedAt ?? null,
            verification.createdAt,
            verification.updatedAt,
            expectedUpdatedAt,
          ],
        );

        const written = (result.rowCount ?? 0) === 1;

        // Only a landed write queues the decision notification; a lost optimistic-concurrency race
        // appends nothing, so a notice is never sent for a decision that never happened
        // (`transactional-outbox-design.md` §5, §8).
        if (written && event) {
          await appendOutboxEvent(client, event);
        }

        return written;
      });
    },
  };
}

export function getPostgresVerificationRepository(): VerificationRepository {
  if (!globalThis.__okkhorPostgresVerificationRepository) {
    globalThis.__okkhorPostgresVerificationRepository = createPostgresVerificationRepository(getPool());
  }

  return globalThis.__okkhorPostgresVerificationRepository;
}
