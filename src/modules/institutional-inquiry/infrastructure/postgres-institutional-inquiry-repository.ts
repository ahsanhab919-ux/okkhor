import type { Pool } from "pg";

import type {
  InstitutionalInquiry,
  InstitutionalInquiryRepository,
} from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresInstitutionalInquiryRow = {
  id: string;
  email: string;
  created_at: Date | string;
};

declare global {
  var __okkhorPostgresInstitutionalInquiryRepository: InstitutionalInquiryRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapInquiryRow(row: PostgresInstitutionalInquiryRow): InstitutionalInquiry {
  return {
    id: row.id,
    email: row.email,
    createdAt: toIsoRequired(row.created_at),
  };
}

function createPostgresInstitutionalInquiryRepository(pool: Pool): InstitutionalInquiryRepository {
  return {
    async createInquiry(inquiry) {
      const result = await pool.query<PostgresInstitutionalInquiryRow>(
        `
          INSERT INTO institutional_inquiries (id, email, created_at)
          VALUES ($1, $2, $3)
          RETURNING id, email, created_at
        `,
        [inquiry.id, inquiry.email, inquiry.createdAt],
      );

      return result.rows[0] ? mapInquiryRow(result.rows[0]) : inquiry;
    },
  };
}

export function getPostgresInstitutionalInquiryRepository(): InstitutionalInquiryRepository {
  if (!globalThis.__okkhorPostgresInstitutionalInquiryRepository) {
    globalThis.__okkhorPostgresInstitutionalInquiryRepository =
      createPostgresInstitutionalInquiryRepository(getSharedPostgresPool());
  }

  return globalThis.__okkhorPostgresInstitutionalInquiryRepository;
}
