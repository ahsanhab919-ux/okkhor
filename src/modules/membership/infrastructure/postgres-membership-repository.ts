import type { Pool, PoolClient } from "pg";

import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";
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
  gateway_payment_id: string | null;
  gateway_trx_id: string | null;
  refunded_at: Date | string | null;
  refund_reference: string | null;
  refund_idempotency_key: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type MembershipRow = {
  user_id: string;
  access_starts_at: Date | string;
  access_ends_at: Date | string;
  tier: string | null;
  plan_code: string | null;
  revoked_at: Date | string | null;
  cancel_at_period_end: boolean;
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
    gatewayPaymentId: row.gateway_payment_id ?? undefined,
    gatewayTrxId: row.gateway_trx_id ?? undefined,
    refundedAt: toIso(row.refunded_at),
    refundReference: row.refund_reference ?? undefined,
    refundIdempotencyKey: row.refund_idempotency_key ?? undefined,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapMembershipRow(row: MembershipRow): MembershipRecord {
  return {
    userId: row.user_id,
    accessStartsAt: toIsoRequired(row.access_starts_at),
    accessEndsAt: toIsoRequired(row.access_ends_at),
    tier: (row.tier ?? undefined) as MembershipRecord["tier"],
    planCode: row.plan_code ?? undefined,
    revokedAt: toIso(row.revoked_at),
    cancelAtPeriodEnd: row.cancel_at_period_end || undefined,
    updatedAt: toIsoRequired(row.updated_at),
  };
}

/**
 * Writes the member's access window on the caller's connection, so it can join a surrounding
 * transaction (activation or a plain grant). `ON CONFLICT (user_id)` makes a grant an upsert. The
 * cancel flag is written from the record too, so a fresh window (which carries no flag) clears a
 * pending cancellation — paying again resumes the membership.
 */
async function upsertMembershipRow(client: PoolClient, record: MembershipRecord): Promise<void> {
  await client.query(
    `INSERT INTO memberships (user_id, access_starts_at, access_ends_at, tier, plan_code, revoked_at, cancel_at_period_end, updated_at)
     VALUES ($1, $2::timestamptz, $3::timestamptz, $4, $5, $6::timestamptz, $7, $8::timestamptz)
     ON CONFLICT (user_id) DO UPDATE SET
       access_starts_at = EXCLUDED.access_starts_at,
       access_ends_at = EXCLUDED.access_ends_at,
       tier = EXCLUDED.tier,
       plan_code = EXCLUDED.plan_code,
       revoked_at = EXCLUDED.revoked_at,
       cancel_at_period_end = EXCLUDED.cancel_at_period_end,
       updated_at = EXCLUDED.updated_at`,
    [
      record.userId,
      record.accessStartsAt,
      record.accessEndsAt,
      record.tier ?? null,
      record.planCode ?? null,
      record.revokedAt ?? null,
      record.cancelAtPeriodEnd ?? false,
      record.updatedAt,
    ],
  );
}

/**
 * Reads the member's current window on the caller's connection, so it can join a surrounding
 * transaction and observe the latest committed state once that transaction holds the member lock.
 */
async function readMembershipRow(
  client: PoolClient,
  userId: string,
): Promise<MembershipRecord | undefined> {
  const { rows } = await client.query<MembershipRow>(
    `SELECT * FROM memberships WHERE user_id = $1 LIMIT 1`,
    [userId],
  );
  return rows[0] ? mapMembershipRow(rows[0]) : undefined;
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

    async getPaymentById(id) {
      const { rows } = await pool.query<PaymentRow>(
        `SELECT * FROM membership_payments WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ? mapPaymentRow(rows[0]) : undefined;
    },

    async getPaymentByReference(provider, providerReference) {
      const { rows } = await pool.query<PaymentRow>(
        `SELECT * FROM membership_payments WHERE provider = $1 AND provider_reference = $2 LIMIT 1`,
        [provider, providerReference],
      );
      return rows[0] ? mapPaymentRow(rows[0]) : undefined;
    },

    async getLatestPaymentForUser(userId, status) {
      const { rows } = status
        ? await pool.query<PaymentRow>(
            `SELECT * FROM membership_payments
              WHERE user_id = $1 AND status = $2 ORDER BY created_at DESC LIMIT 1`,
            [userId, status],
          )
        : await pool.query<PaymentRow>(
            `SELECT * FROM membership_payments
              WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
            [userId],
          );
      return rows[0] ? mapPaymentRow(rows[0]) : undefined;
    },

    async updatePayment(payment) {
      await pool.query(
        `UPDATE membership_payments
            SET plan_code = $2, amount_minor = $3, currency = $4, access_days = $5,
                status = $6, confirmed_at = $7::timestamptz, access_applied_at = $8::timestamptz,
                gateway_payment_id = $10, gateway_trx_id = $11, refunded_at = $12::timestamptz,
                refund_reference = $13, refund_idempotency_key = $14, updated_at = $9::timestamptz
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
          payment.gatewayPaymentId ?? null,
          payment.gatewayTrxId ?? null,
          payment.refundedAt ?? null,
          payment.refundReference ?? null,
          payment.refundIdempotencyKey ?? null,
        ],
      );
    },

    async markPaymentUnpaidIfPending(paymentId, status, updatedAt) {
      const result = await pool.query(
        `UPDATE membership_payments
            SET status = $2, updated_at = $3::timestamptz
          WHERE id = $1 AND status = 'pending'`,
        [paymentId, status, updatedAt],
      );
      return (result.rowCount ?? 0) === 1;
    },

    async isProviderEventProcessed(provider, eventId) {
      const { rows } = await pool.query(
        `SELECT 1 FROM membership_webhook_events WHERE provider = $1 AND event_id = $2 LIMIT 1`,
        [provider, eventId],
      );
      return rows.length === 1;
    },

    async claimProviderEvent(provider, eventId, receivedAt) {
      const { rowCount } = await pool.query(
        `INSERT INTO membership_webhook_events (provider, event_id, received_at)
         VALUES ($1, $2, $3::timestamptz)
         ON CONFLICT (provider, event_id) DO NOTHING`,
        [provider, eventId, receivedAt],
      );
      return rowCount === 1;
    },

    async claimRefund(paymentId, idempotencyKey, claimedAt) {
      // One transaction, serialized per payment by an advisory lock, so two concurrent refunds of
      // one payment run one at a time: the first stamps its key and the second sees it and gets no
      // row. The lock is released automatically at COMMIT/ROLLBACK; the key is namespaced so it
      // never collides with another module's lock.
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `refund:${paymentId}`,
        ]);

        const { rows, rowCount } = await client.query<PaymentRow>(
          `UPDATE membership_payments
              SET refund_idempotency_key = $2, updated_at = $3::timestamptz
            WHERE id = $1 AND status = 'confirmed' AND refund_idempotency_key IS NULL
            RETURNING *`,
          [paymentId, idempotencyKey, claimedAt],
        );

        return rowCount === 1 && rows[0] ? mapPaymentRow(rows[0]) : undefined;
      });
    },

    async releaseRefundClaim(paymentId, idempotencyKey) {
      // Only a claim that has not settled. A refunded row keeps its key so a retry cannot
      // call the gateway a second time.
      await pool.query(
        `UPDATE membership_payments
            SET refund_idempotency_key = NULL, updated_at = now()
          WHERE id = $1 AND status = 'confirmed' AND refund_idempotency_key = $2`,
        [paymentId, idempotencyKey],
      );
    },

    async settleRefund(paymentId, idempotencyKey, details) {
      const { rowCount } = await pool.query(
        `UPDATE membership_payments
            SET status = 'refunded', refunded_at = $3::timestamptz, refund_reference = $4,
                updated_at = $3::timestamptz
          WHERE id = $1 AND status = 'confirmed' AND refund_idempotency_key = $2`,
        [paymentId, idempotencyKey, details.refundedAt, details.refundReference],
      );
      return rowCount === 1;
    },

    async activatePayment(payment, build) {
      // One transaction, serialized per member by an advisory lock: every entitlement update for a
      // member waits its turn, then re-reads the now-committed window, so two concurrent renewals
      // each extend from the other's result instead of the later write overwriting the earlier term
      // (`D5`, `P1`). The lock is released automatically at COMMIT/ROLLBACK. The key is namespaced
      // so it never collides with another module's per-user lock (e.g. playback admission).
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [
          `membership:${payment.userId}`,
        ]);

        // The `AND status = 'pending'` predicate is the guard: two concurrent deliveries of one
        // provider event serialize on this row, so exactly one matches and the other gets no row.
        const { rowCount } = await client.query(
          `UPDATE membership_payments
              SET status = 'confirmed', confirmed_at = $2::timestamptz,
                  access_applied_at = $3::timestamptz, gateway_trx_id = $4,
                  updated_at = $5::timestamptz
            WHERE id = $1 AND status = 'pending'`,
          [
            payment.id,
            payment.confirmedAt ?? null,
            payment.accessAppliedAt ?? null,
            payment.gatewayTrxId ?? null,
            payment.updatedAt,
          ],
        );

        // A concurrent delivery that lost the race (or a replay) matches no row: commit nothing so
        // the payment keeps the winner's `confirmed` state and no second membership is granted.
        if (rowCount !== 1) {
          return false;
        }

        // Read the member's current window *under the lock* so the renewal extends from the latest
        // committed state rather than a stale snapshot.
        const existing = await readMembershipRow(client, payment.userId);
        const { record, event } = build(existing, payment.confirmedAt ?? payment.updatedAt);

        await upsertMembershipRow(client, record);

        // The confirmation, the entitlement, and the intent to notify commit together — a crash
        // between any two would otherwise strand a confirmed payment without access, and a replay
        // would short-circuit at the `confirmed` status and never grant it
        // (`transactional-outbox-design.md` §5). Only the postgres store is durable, so the memory
        // store ignores the event and the route delivers through the fallback.
        if (event) {
          await appendOutboxEvent(client, event);
        }

        return true;
      });
    },

    async setGatewayPaymentId(id, gatewayPaymentId) {
      await pool.query(
        `UPDATE membership_payments SET gateway_payment_id = $2, updated_at = now() WHERE id = $1`,
        [id, gatewayPaymentId],
      );
    },

    async listPayments({ limit, status }) {
      const { rows } = status
        ? await pool.query<PaymentRow>(
            `SELECT * FROM membership_payments WHERE status = $1 ORDER BY created_at DESC LIMIT $2`,
            [status, limit],
          )
        : await pool.query<PaymentRow>(
            `SELECT * FROM membership_payments ORDER BY created_at DESC LIMIT $1`,
            [limit],
          );
      return rows.map(mapPaymentRow);
    },

    async listPaymentsForUser(userId, options = {}) {
      const limit = options.limit ?? 50;
      // Keyset predicate on `(created_at, id)` so a "Load more" page never skips or repeats a row
      // (the same ordering the memory store mirrors).
      const { rows } = await pool.query<PaymentRow>(
        `SELECT * FROM membership_payments
          WHERE user_id = $1
            AND ($2::text IS NULL OR status = $2)
            AND (
              $3::timestamptz IS NULL
              OR created_at < $3::timestamptz
              OR (created_at = $3::timestamptz AND id < $4::uuid)
            )
          ORDER BY created_at DESC, id DESC
          LIMIT $5`,
        [userId, options.status ?? null, options.before?.createdAt ?? null, options.before?.id ?? null, limit],
      );
      return rows.map(mapPaymentRow);
    },

    async getMembership(userId) {
      const { rows } = await pool.query<MembershipRow>(
        `SELECT * FROM memberships WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      return rows[0] ? mapMembershipRow(rows[0]) : undefined;
    },

    async upsertMembership(record, event) {
      await withTransaction(async (client) => {
        await upsertMembershipRow(client, record);

        // The grant and the intent to notify commit together — a crash between them is closed
        // (`transactional-outbox-design.md` §5). Only the postgres store is durable, so the memory
        // store ignores the event and the route delivers through the fallback.
        if (event) {
          await appendOutboxEvent(client, event);
        }
      });
    },

    async setMembershipRevoked(userId, revokedAt) {
      await pool.query(
        `UPDATE memberships SET revoked_at = $2::timestamptz, updated_at = now() WHERE user_id = $1`,
        [userId, revokedAt],
      );
    },

    async setMembershipCancelAtPeriodEnd(userId, cancelAtPeriodEnd, updatedAt) {
      // The access window is untouched: the member keeps the window they paid for. Only the
      // renewal intent changes.
      await pool.query(
        `UPDATE memberships
            SET cancel_at_period_end = $2, updated_at = $3::timestamptz
          WHERE user_id = $1`,
        [userId, cancelAtPeriodEnd, updatedAt],
      );
    },

    async listExpiringMemberships(withinDays, now) {
      const { rows } = await pool.query<{ user_id: string; access_ends_at: Date | string }>(
        `SELECT user_id, access_ends_at FROM memberships
          WHERE revoked_at IS NULL
            AND access_ends_at > $1::timestamptz
            AND access_ends_at <= ($1::timestamptz + ($2 || ' days')::interval)
          ORDER BY access_ends_at ASC`,
        [now.toISOString(), withinDays],
      );

      return rows.map((row) => ({
        userId: row.user_id,
        accessEndsAt: toIsoRequired(row.access_ends_at),
      }));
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
