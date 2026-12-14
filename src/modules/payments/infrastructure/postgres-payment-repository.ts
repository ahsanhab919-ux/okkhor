import type { Pool } from "pg";

import type {
  RevenueEntry,
  RevenueRepository,
  RevenueSource,
  RevenueStatus,
  RevenueStatusTotal,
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

/**
 * Ceiling for the ledger reads. The console and wallet render a screen of entries, and their
 * revenue totals now come from `sumEntriesByStatus` rather than the list, so a limit can no longer
 * understate a figure (audit D7).
 */
const ENTRY_LIST_LIMIT = 200;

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
          LIMIT $1
        `,
        [ENTRY_LIST_LIMIT],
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
          LIMIT $2
        `,
        [scholarId, ENTRY_LIST_LIMIT],
      );

      return result.rows.map(mapEntryRow);
    },
    async sumEntriesByStatus(scholarId) {
      const result = scholarId
        ? await pool.query<{ status: string; total: string; count: string }>(
            `
              SELECT status, SUM(amount)::text AS total, COUNT(*)::text AS count
              FROM revenue_entries
              WHERE attributed_scholar_id = $1
              GROUP BY status
            `,
            [scholarId],
          )
        : await pool.query<{ status: string; total: string; count: string }>(
            `
              SELECT status, SUM(amount)::text AS total, COUNT(*)::text AS count
              FROM revenue_entries
              GROUP BY status
            `,
          );

      return result.rows.map(
        (row): RevenueStatusTotal => ({
          status: row.status as RevenueStatus,
          total: Number(row.total),
          count: Number(row.count),
        }),
      );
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
