import type { Pool } from "pg";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import type {
  MembershipPayment,
  MembershipPaymentStatus,
  MembershipRecord,
  MembershipRepository,
} from "../domain/membership-types";

type PaymentRow = {
  id: string;
  user_id: string;
  provider: string;
  provider_reference: string | null;
  plan_code: string | null;
  amount_minor: string;
  currency: string;
  access_days: number | null;
  status: string;
  confirmed_at: Date | string | null;
  access_applied_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type MembershipRow = {
  user_id: string;
  access_starts_at: Date | string;
  access_ends_at: Date | string;
  revoked_at: Date | string | null;
  updated_at: Date | string;
};

function toIso(value: Date | string | null): string | undefined {
  if (value === null) {
    return undefined;
  }
  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapPaymentRow(row: PaymentRow): MembershipPayment {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    providerReference: row.provider_reference ?? undefined,
    planCode: row.plan_code ?? undefined,
    amountMinor: Number.parseInt(row.amount_minor, 10),
    currency: row.currency,
    accessDays: row.access_days ?? undefined,
    status: row.status as MembershipPaymentStatus,
    confirmedAt: toIso(row.confirmed_at),
    accessAppliedAt: toIso(row.access_applied_at),
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapMembershipRow(row: MembershipRow): MembershipRecord {
  return {
    userId: row.user_id,
    accessStartsAt: toIsoRequired(row.access_starts_at),
    accessEndsAt: toIsoRequired(row.access_ends_at),
    revokedAt: toIso(row.revoked_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function createPostgresMembershipRepository(pool: Pool): MembershipRepository {
  return {
    async createPayment(payment) {
      await pool.query(
        `INSERT INTO membership_payments
           (id, user_id, provider, provider_reference, plan_code, amount_minor, currency, access_days, status, confirmed_at, access_applied_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::timestamptz, $11::timestamptz, $12::timestamptz, $13::timestamptz)
         ON CONFLICT (provider, provider_reference) DO NOTHING`,
        [
          payment.id,
          payment.userId,
          payment.provider,
          payment.providerReference ?? null,
          payment.planCode ?? null,
          payment.amountMinor,
          payment.currency,
          payment.accessDays ?? null,
          payment.status,
          payment.confirmedAt ?? null,
          payment.accessAppliedAt ?? null,
          payment.createdAt,
          payment.updatedAt,
        ],
      );
    },

    async getPaymentByReference(provider, providerReference) {
      const { rows } = await pool.query<PaymentRow>(
        `SELECT * FROM membership_payments WHERE provider = $1 AND provider_reference = $2 LIMIT 1`,
        [provider, providerReference],
      );
      return rows[0] ? mapPaymentRow(rows[0]) : undefined;
    },

    async updatePayment(payment) {
      await pool.query(
        `UPDATE membership_payments
            SET plan_code = $2, amount_minor = $3, currency = $4, access_days = $5,
                status = $6, confirmed_at = $7::timestamptz, access_applied_at = $8::timestamptz, updated_at = $9::timestamptz
          WHERE id = $1`,
        [
          payment.id,
          payment.planCode ?? null,
          payment.amountMinor,
          payment.currency,
          payment.accessDays ?? null,
          payment.status,
          payment.confirmedAt ?? null,
          payment.accessAppliedAt ?? null,
          payment.updatedAt,
        ],
      );
    },

    async getMembership(userId) {
      const { rows } = await pool.query<MembershipRow>(
        `SELECT * FROM memberships WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      return rows[0] ? mapMembershipRow(rows[0]) : undefined;
    },

    async upsertMembership(record) {
      await pool.query(
        `INSERT INTO memberships (user_id, access_starts_at, access_ends_at, revoked_at, updated_at)
         VALUES ($1, $2::timestamptz, $3::timestamptz, $4::timestamptz, $5::timestamptz)
         ON CONFLICT (user_id) DO UPDATE SET
           access_starts_at = EXCLUDED.access_starts_at,
           access_ends_at = EXCLUDED.access_ends_at,
           revoked_at = EXCLUDED.revoked_at,
           updated_at = EXCLUDED.updated_at`,
        [
          record.userId,
          record.accessStartsAt,
          record.accessEndsAt,
          record.revokedAt ?? null,
          record.updatedAt,
        ],
      );
    },
  };
}

declare global {
  var __okkhorPostgresMembershipRepository: MembershipRepository | undefined;
}

export function getPostgresMembershipRepository(): MembershipRepository {
  if (!globalThis.__okkhorPostgresMembershipRepository) {
    globalThis.__okkhorPostgresMembershipRepository = createPostgresMembershipRepository(
      getSharedPostgresPool(),
    );
  }
  return globalThis.__okkhorPostgresMembershipRepository;
}
