import type { Pool } from "pg";

import type {
  RevenueEntry,
  RevenueRepository,
  RevenueSource,
  RevenueStatus,
} from "@/src/modules/payments/domain/payment-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresRevenueEntryRow = {
  id: string;
  label: string;
  source: RevenueSource;
  amount: number;
  status: RevenueStatus;
  recorded_by: string;
  recorded_at: Date | string;
  updated_at: Date | string;
  attributed_scholar_id: string | null;
};

const ENTRY_COLUMNS =
  "id, label, source, amount, status, recorded_by, recorded_at, updated_at, attributed_scholar_id";

declare global {
  var __okkhorPostgresRevenueRepository: RevenueRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapEntryRow(row: PostgresRevenueEntryRow): RevenueEntry {
  return {
    id: row.id,
    label: row.label,
    source: row.source,
    amount: row.amount,
    status: row.status,
    recordedBy: row.recorded_by,
    recordedAt: toIsoRequired(row.recorded_at),
    updatedAt: toIsoRequired(row.updated_at),
    attributedScholarId: row.attributed_scholar_id ?? undefined,
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresRevenueRepository(pool: Pool): RevenueRepository {
  return {
    async createEntry(entry) {
      const result = await pool.query<PostgresRevenueEntryRow>(
        `
          INSERT INTO revenue_entries (id, label, source, amount, status, recorded_by, recorded_at, updated_at, attributed_scholar_id)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING ${ENTRY_COLUMNS}
        `,
        [
          entry.id,
          entry.label,
          entry.source,
          entry.amount,
          entry.status,
          entry.recordedBy,
          entry.recordedAt,
          entry.updatedAt,
          entry.attributedScholarId ?? null,
        ],
      );

      return result.rows[0] ? mapEntryRow(result.rows[0]) : entry;
    },
    async listEntries() {
      const result = await pool.query<PostgresRevenueEntryRow>(
        `
          SELECT ${ENTRY_COLUMNS}
          FROM revenue_entries
          ORDER BY recorded_at DESC, id DESC
        `,
      );

      return result.rows.map(mapEntryRow);
    },
    async listEntriesByScholar(scholarId) {
      const result = await pool.query<PostgresRevenueEntryRow>(
        `
          SELECT ${ENTRY_COLUMNS}
          FROM revenue_entries
          WHERE attributed_scholar_id = $1
          ORDER BY recorded_at DESC, id DESC
        `,
        [scholarId],
      );

      return result.rows.map(mapEntryRow);
    },
    async updateEntryStatus(id, status, updatedAt) {
      const result = await pool.query<PostgresRevenueEntryRow>(
        `
          UPDATE revenue_entries
          SET status = $2, updated_at = $3
          WHERE id = $1
          RETURNING ${ENTRY_COLUMNS}
        `,
        [id, status, updatedAt],
      );

      return result.rows[0] ? mapEntryRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresRevenueRepository(): RevenueRepository {
  if (!globalThis.__okkhorPostgresRevenueRepository) {
    globalThis.__okkhorPostgresRevenueRepository = createPostgresRevenueRepository(getPool());
  }

  return globalThis.__okkhorPostgresRevenueRepository;
}
