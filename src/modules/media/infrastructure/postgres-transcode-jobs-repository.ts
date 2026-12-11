import type { Pool } from "pg";

import {
  TRANSCODE_JOB_STATUSES,
  TRANSCODE_MAX_ATTEMPTS,
  type TranscodeJob,
  type TranscodeJobStatus,
  type TranscodeJobsRepository,
} from "@/src/modules/media/domain/transcode-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresTranscodeJobRow = {
  id: string;
  asset_id: string;
  source_key: string;
  output_prefix: string;
  status: string;
  attempts: number;
  error: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  started_at: Date | string | null;
  completed_at: Date | string | null;
};

const COLUMNS =
  "id, asset_id, source_key, output_prefix, status, attempts, error, created_at, updated_at, started_at, completed_at";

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

/** Narrows a stored status string to the union; an unknown value reads back as `queued`. */
function mapStatus(status: string): TranscodeJobStatus {
  return (TRANSCODE_JOB_STATUSES as readonly string[]).includes(status)
    ? (status as TranscodeJobStatus)
    : "queued";
}

function mapRow(row: PostgresTranscodeJobRow): TranscodeJob {
  return {
    id: row.id,
    assetId: row.asset_id,
    sourceKey: row.source_key,
    outputPrefix: row.output_prefix,
    status: mapStatus(row.status),
    attempts: Number(row.attempts),
    error: row.error || undefined,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
    startedAt: toIso(row.started_at),
    completedAt: toIso(row.completed_at),
  };
}

declare global {
  var __okkhorPostgresTranscodeJobsRepository: TranscodeJobsRepository | undefined;
}

function createPostgresTranscodeJobsRepository(pool: Pool): TranscodeJobsRepository {
  return {
    async enqueueJob(job) {
      // The partial unique index on live asset ids makes a re-trigger a no-op.
      await pool.query(
        `
          INSERT INTO media_transcode_jobs (${COLUMNS})
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          ON CONFLICT DO NOTHING
        `,
        [
          job.id,
          job.assetId,
          job.sourceKey,
          job.outputPrefix,
          job.status,
          job.attempts,
          job.error ?? null,
          job.createdAt,
          job.updatedAt,
          job.startedAt ?? null,
          job.completedAt ?? null,
        ],
      );
    },
    async claimNextQueued(now) {
      // `FOR UPDATE SKIP LOCKED` + `RETURNING` makes the claim atomic across nodes (`ADR-008`).
      const result = await pool.query<PostgresTranscodeJobRow>(
        `
          UPDATE media_transcode_jobs
          SET status = 'running', started_at = $1, updated_at = $1
          WHERE id = (
            SELECT id FROM media_transcode_jobs
            WHERE status = 'queued'
            ORDER BY attempts ASC, created_at ASC, id ASC
            FOR UPDATE SKIP LOCKED
            LIMIT 1
          )
          RETURNING ${COLUMNS}
        `,
        [now],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },
    async markSucceeded(jobId, now) {
      await pool.query(
        `
          UPDATE media_transcode_jobs
          SET status = 'succeeded', error = NULL, completed_at = $2, updated_at = $2
          WHERE id = $1
        `,
        [jobId, now],
      );
    },
    async markFailed(jobId, error, now) {
      await pool.query(
        `
          UPDATE media_transcode_jobs
          SET attempts = attempts + 1,
              status = CASE WHEN attempts + 1 >= $3 THEN 'failed' ELSE 'queued' END,
              error = $2,
              completed_at = CASE WHEN attempts + 1 >= $3 THEN $4::timestamptz ELSE NULL END,
              updated_at = $4
          WHERE id = $1
        `,
        [jobId, error, TRANSCODE_MAX_ATTEMPTS, now],
      );
    },
    async reclaimExpired(now, staleBefore) {
      // A stranded `running` row (worker crash mid-transcode) is retried exactly like a failed
      // attempt: `attempts` climbs and the row requeues, or becomes terminal at the ceiling.
      const result = await pool.query(
        `
          UPDATE media_transcode_jobs
          SET attempts = attempts + 1,
              status = CASE WHEN attempts + 1 >= $3 THEN 'failed' ELSE 'queued' END,
              error = 'Transcode worker lease expired.',
              started_at = CASE WHEN attempts + 1 >= $3 THEN started_at ELSE NULL END,
              completed_at = CASE WHEN attempts + 1 >= $3 THEN $1::timestamptz ELSE NULL END,
              updated_at = $1
          WHERE status = 'running' AND started_at IS NOT NULL AND started_at < $2
        `,
        [now, staleBefore, TRANSCODE_MAX_ATTEMPTS],
      );

      return result.rowCount ?? 0;
    },
    async getJobById(jobId) {
      const result = await pool.query<PostgresTranscodeJobRow>(
        `SELECT ${COLUMNS} FROM media_transcode_jobs WHERE id = $1 LIMIT 1`,
        [jobId],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },
    async findLiveJobByAssetId(assetId) {
      const result = await pool.query<PostgresTranscodeJobRow>(
        `
          SELECT ${COLUMNS} FROM media_transcode_jobs
          WHERE asset_id = $1 AND status IN ('queued', 'running')
          ORDER BY created_at ASC, id ASC
          LIMIT 1
        `,
        [assetId],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresTranscodeJobsRepository(): TranscodeJobsRepository {
  if (!globalThis.__okkhorPostgresTranscodeJobsRepository) {
    globalThis.__okkhorPostgresTranscodeJobsRepository = createPostgresTranscodeJobsRepository(
      getSharedPostgresPool(),
    );
  }

  return globalThis.__okkhorPostgresTranscodeJobsRepository;
}
