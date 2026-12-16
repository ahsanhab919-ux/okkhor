import type { Pool } from "pg";

import type {
  VideoFormat,
  VideoLanguage,
  VideoProduction,
  VideoRepository,
  VideoStatus,
  VideoStatusCount,
} from "@/src/modules/video/domain/video-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresVideoProductionRow = {
  id: string;
  title: string;
  language: VideoLanguage;
  format: VideoFormat;
  status: VideoStatus;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
};

const PRODUCTION_COLUMNS = "id, title, language, format, status, created_by, created_at, updated_at";

declare global {
  var __okkhorPostgresVideoRepository: VideoRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapProductionRow(row: PostgresVideoProductionRow): VideoProduction {
  return {
    id: row.id,
    title: row.title,
    language: row.language,
    format: row.format,
    status: row.status,
    createdBy: row.created_by,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

/**
 * Ceiling for the production list. The studio renders a screen of productions, and its
 * in-production/published tallies now come from `countProductionsByStatus` rather than the list, so a
 * limit can no longer understate a figure (audit D7).
 */
const PRODUCTION_LIST_LIMIT = 200;

function createPostgresVideoRepository(pool: Pool): VideoRepository {
  return {
    async createProduction(production) {
      const result = await pool.query<PostgresVideoProductionRow>(
        `
          INSERT INTO video_productions (id, title, language, format, status, created_by, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING ${PRODUCTION_COLUMNS}
        `,
        [
          production.id,
          production.title,
          production.language,
          production.format,
          production.status,
          production.createdBy,
          production.createdAt,
          production.updatedAt,
        ],
      );

      return result.rows[0] ? mapProductionRow(result.rows[0]) : production;
    },
    async listProductions() {
      const result = await pool.query<PostgresVideoProductionRow>(
        `
          SELECT ${PRODUCTION_COLUMNS}
          FROM video_productions
          ORDER BY created_at DESC, id DESC
          LIMIT $1
        `,
        [PRODUCTION_LIST_LIMIT],
      );

      return result.rows.map(mapProductionRow);
    },
    async countProductionsByStatus() {
      const result = await pool.query<{ status: string; count: string }>(
        "SELECT status, COUNT(*)::text AS count FROM video_productions GROUP BY status",
      );

      return result.rows.map(
        (row): VideoStatusCount => ({
          status: row.status as VideoStatus,
          count: Number(row.count),
        }),
      );
    },
    async updateProductionStatus(id, status, updatedAt) {
      const result = await pool.query<PostgresVideoProductionRow>(
        `
          UPDATE video_productions
          SET status = $2, updated_at = $3
          WHERE id = $1
          RETURNING ${PRODUCTION_COLUMNS}
        `,
        [id, status, updatedAt],
      );

      return result.rows[0] ? mapProductionRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresVideoRepository(): VideoRepository {
  if (!globalThis.__okkhorPostgresVideoRepository) {
    globalThis.__okkhorPostgresVideoRepository = createPostgresVideoRepository(getPool());
  }

  return globalThis.__okkhorPostgresVideoRepository;
}
