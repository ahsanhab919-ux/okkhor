import { Pool } from "pg";

import type {
  RevenueEntry,
  RevenueRepository,
  RevenueSource,
  RevenueStatus,
} from "@/src/modules/payments/domain/payment-types";
import { getPostgresPoolConfig } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresRevenueEntryRow = {
  id: string;
  label: string;
  source: RevenueSource;
  amount: number;
  status: RevenueStatus;
  recorded_by: string;
  recorded_at: string;
  updated_at: string;
};

const ENTRY_COLUMNS = "id, label, source, amount, status, recorded_by, recorded_at, updated_at";

declare global {
  var __okkhorPaymentsPool: Pool | undefined;
  var __okkhorPostgresRevenueRepository: RevenueRepository | undefined;
}

function mapEntryRow(row: PostgresRevenueEntryRow): RevenueEntry {
  return {
    id: row.id,
    label: row.label,
    source: row.source,
    amount: row.amount,
    status: row.status,
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
    updatedAt: row.updated_at,
  };
}

function getPool() {
  if (!globalThis.__okkhorPaymentsPool) {
    globalThis.__okkhorPaymentsPool = new Pool(getPostgresPoolConfig());
  }

  return globalThis.__okkhorPaymentsPool;
}

function createPostgresRevenueRepository(pool: Pool): RevenueRepository {
  return {
    async createEntry(entry) {
      const result = await pool.query<PostgresRevenueEntryRow>(
        `
          INSERT INTO revenue_entries (id, label, source, amount, status, recorded_by, recorded_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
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
