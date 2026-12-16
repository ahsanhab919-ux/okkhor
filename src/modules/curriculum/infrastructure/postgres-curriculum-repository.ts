import type { Pool } from "pg";

import type {
  CurriculumLevel,
  CurriculumRepository,
  CurriculumStatus,
  CurriculumStatusCount,
  CurriculumUnit,
} from "@/src/modules/curriculum/domain/curriculum-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresCurriculumUnitRow = {
  id: string;
  title: string;
  class_level: CurriculumLevel;
  subject: string;
  summary: string | null;
  status: CurriculumStatus;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
};

const UNIT_COLUMNS = "id, title, class_level, subject, summary, status, created_by, created_at, updated_at";

declare global {
  var __okkhorPostgresCurriculumRepository: CurriculumRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapUnitRow(row: PostgresCurriculumUnitRow): CurriculumUnit {
  return {
    id: row.id,
    title: row.title,
    level: row.class_level,
    subject: row.subject,
    summary: row.summary ?? undefined,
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
 * Ceiling for the unit list. The console renders a screen of units, and its published/draft tallies
 * now come from `countUnitsByStatus` rather than the list, so a limit can no longer understate a
 * figure (audit D7).
 */
const UNIT_LIST_LIMIT = 200;

function createPostgresCurriculumRepository(pool: Pool): CurriculumRepository {
  return {
    async createUnit(unit) {
      const result = await pool.query<PostgresCurriculumUnitRow>(
        `
          INSERT INTO curriculum_units (id, title, class_level, subject, summary, status, created_by, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING ${UNIT_COLUMNS}
        `,
        [
          unit.id,
          unit.title,
          unit.level,
          unit.subject,
          unit.summary ?? null,
          unit.status,
          unit.createdBy,
          unit.createdAt,
          unit.updatedAt,
        ],
      );

      return result.rows[0] ? mapUnitRow(result.rows[0]) : unit;
    },
    async listUnits() {
      const result = await pool.query<PostgresCurriculumUnitRow>(
        `
          SELECT ${UNIT_COLUMNS}
          FROM curriculum_units
          ORDER BY created_at DESC, id DESC
          LIMIT $1
        `,
        [UNIT_LIST_LIMIT],
      );

      return result.rows.map(mapUnitRow);
    },
    async countUnitsByStatus() {
      const result = await pool.query<{ status: string; count: string }>(
        "SELECT status, COUNT(*)::text AS count FROM curriculum_units GROUP BY status",
      );

      return result.rows.map(
        (row): CurriculumStatusCount => ({
          status: row.status as CurriculumStatus,
          count: Number(row.count),
        }),
      );
    },
    async updateUnitStatus(id, status, updatedAt) {
      const result = await pool.query<PostgresCurriculumUnitRow>(
        `
          UPDATE curriculum_units
          SET status = $2, updated_at = $3
          WHERE id = $1
          RETURNING ${UNIT_COLUMNS}
        `,
        [id, status, updatedAt],
      );

      return result.rows[0] ? mapUnitRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresCurriculumRepository(): CurriculumRepository {
  if (!globalThis.__okkhorPostgresCurriculumRepository) {
    globalThis.__okkhorPostgresCurriculumRepository = createPostgresCurriculumRepository(getPool());
  }

  return globalThis.__okkhorPostgresCurriculumRepository;
}
