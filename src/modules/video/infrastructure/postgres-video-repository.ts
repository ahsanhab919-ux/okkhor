import { Pool } from "pg";

import type {
  VideoFormat,
  VideoLanguage,
  VideoProduction,
  VideoRepository,
  VideoStatus,
} from "@/src/modules/video/domain/video-types";
import { getPostgresPoolConfig } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresVideoProductionRow = {
  id: string;
  title: string;
  language: VideoLanguage;
  format: VideoFormat;
  status: VideoStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
};

const PRODUCTION_COLUMNS = "id, title, language, format, status, created_by, created_at, updated_at";

declare global {
  var __okkhorVideoPool: Pool | undefined;
  var __okkhorPostgresVideoRepository: VideoRepository | undefined;
}

function mapProductionRow(row: PostgresVideoProductionRow): VideoProduction {
  return {
    id: row.id,
    title: row.title,
    language: row.language,
    format: row.format,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getPool() {
  if (!globalThis.__okkhorVideoPool) {
    globalThis.__okkhorVideoPool = new Pool(getPostgresPoolConfig());
  }

  return globalThis.__okkhorVideoPool;
}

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
        `,
      );

      return result.rows.map(mapProductionRow);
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
