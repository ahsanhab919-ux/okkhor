import type { Pool } from "pg";

import type {
  PayoutMethod,
  PayoutRepository,
  PayoutRequest,
  PayoutStatus,
} from "@/src/modules/payouts/domain/payout-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresPayoutRequestRow = {
  id: string;
  scholar_id: string;
  amount: number;
  method: PayoutMethod;
  account_reference: string;
  status: PayoutStatus;
  note: string | null;
  requested_at: Date | string;
  decided_by: string | null;
  decided_at: Date | string | null;
  updated_at: Date | string;
};

const REQUEST_COLUMNS =
  "id, scholar_id, amount, method, account_reference, status, note, requested_at, decided_by, decided_at, updated_at";

declare global {
  var __okkhorPostgresPayoutRepository: PayoutRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/** Renders a nullable `timestamptz` as an ISO-8601 instant, preserving the null as `undefined`. */
function toIsoOptional(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return toIsoRequired(value);
}

function mapRequestRow(row: PostgresPayoutRequestRow): PayoutRequest {
  return {
    id: row.id,
    scholarId: row.scholar_id,
    amount: row.amount,
    method: row.method,
    accountReference: row.account_reference,
    status: row.status,
    note: row.note ?? undefined,
    requestedAt: toIsoRequired(row.requested_at),
    decidedBy: row.decided_by ?? undefined,
    decidedAt: toIsoOptional(row.decided_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresPayoutRepository(pool: Pool): PayoutRepository {
  return {
    async createRequest(request) {
      const result = await pool.query<PostgresPayoutRequestRow>(
        `
          INSERT INTO payout_requests (id, scholar_id, amount, method, account_reference, status, note, requested_at, decided_by, decided_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          RETURNING ${REQUEST_COLUMNS}
        `,
        [
          request.id,
          request.scholarId,
          request.amount,
          request.method,
          request.accountReference,
          request.status,
          request.note ?? null,
          request.requestedAt,
          request.decidedBy ?? null,
          request.decidedAt ?? null,
          request.updatedAt,
        ],
      );

      return result.rows[0] ? mapRequestRow(result.rows[0]) : request;
    },
    async listRequests(limit) {
      const result = await pool.query<PostgresPayoutRequestRow>(
        `
          SELECT ${REQUEST_COLUMNS}
          FROM payout_requests
          ORDER BY requested_at DESC, id DESC
          LIMIT $1
        `,
        [limit],
      );

      return result.rows.map(mapRequestRow);
    },
    async listRequestsByScholar(scholarId, limit) {
      const result = await pool.query<PostgresPayoutRequestRow>(
        `
          SELECT ${REQUEST_COLUMNS}
          FROM payout_requests
          WHERE scholar_id = $1
          ORDER BY requested_at DESC, id DESC
          LIMIT $2
        `,
        [scholarId, limit],
      );

      return result.rows.map(mapRequestRow);
    },
    async updateRequestStatus(id, status, decidedBy, decidedAt, note) {
      const result = await pool.query<PostgresPayoutRequestRow>(
        `
          UPDATE payout_requests
          SET status = $2, decided_by = $3, decided_at = $4, note = COALESCE($5, note), updated_at = $4
          WHERE id = $1
          RETURNING ${REQUEST_COLUMNS}
        `,
        [id, status, decidedBy, decidedAt, note ?? null],
      );

      return result.rows[0] ? mapRequestRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresPayoutRepository(): PayoutRepository {
  if (!globalThis.__okkhorPostgresPayoutRepository) {
    globalThis.__okkhorPostgresPayoutRepository = createPostgresPayoutRepository(getPool());
  }

  return globalThis.__okkhorPostgresPayoutRepository;
}
