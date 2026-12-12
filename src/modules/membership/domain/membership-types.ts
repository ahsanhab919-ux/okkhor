import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import type { MembershipTier } from "@/src/modules/membership/domain/membership-tiers";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";

export type MembershipPaymentStatus =
  | "pending"
  | "confirmed"
  | "failed"
  | "cancelled"
  | "refunded";

export type MembershipRecord = {
  userId: string;
  accessStartsAt: string;
  accessEndsAt: string;
  tier?: MembershipTier;
  planCode?: string;
  revokedAt?: string;
  updatedAt: string;
};

export type MembershipPayment = {
  id: string;
  userId: string;
  provider: string;
  providerReference?: string;
  planCode?: string;
  amountMinor: number;
  currency: string;
  accessDays?: number;
  status: MembershipPaymentStatus;
  confirmedAt?: string;
  accessAppliedAt?: string;
  gatewayPaymentId?: string;
  gatewayTrxId?: string;
  refundedAt?: string;
  refundReference?: string;
  /**
   * The idempotency key of the refund attempt that claimed this payment. Set atomically when a
   * refund claims the payment, so a concurrent or replayed refund can detect the in-flight claim
   * instead of refunding twice.
   */
  refundIdempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
};

export type MembershipStatus =
  | "none"
  | "pending"
  | "active"
  | "expired"
  | "revoked";

export type MembershipState = {
  status: MembershipStatus;
  accessStartsAt?: string;
  accessEndsAt?: string;
  planCode?: string;
  tier?: MembershipTier;
  /** When the current window ends — the natural renewal date (`§4.4`). */
  renewalAt?: string;
};

export type MembershipActor = { id: string; roles?: readonly string[]; claims: AccessClaims };

export interface MembershipRepository {
  createPayment(payment: MembershipPayment): Promise<void>;
  getPaymentById(id: string): Promise<MembershipPayment | undefined>;
  getPaymentByReference(
    provider: string,
    providerReference: string,
  ): Promise<MembershipPayment | undefined>;
  updatePayment(payment: MembershipPayment): Promise<void>;
  /**
   * Marks a payment `failed` or `cancelled` only while it is still `pending`. Returns `true` when
   * that row changed. A payment that is already `confirmed` or `refunded` is left untouched, so a
   * late failure webhook cannot overwrite a paid confirmation.
   */
  markPaymentUnpaidIfPending(
    paymentId: string,
    status: "failed" | "cancelled",
    updatedAt: string,
  ): Promise<boolean>;
  /**
   * Whether this gateway event id was recorded after handling succeeded. A failed attempt does not
   * record the id, so a provider retry can still be applied.
   */
  isProviderEventProcessed(provider: string, eventId: string): Promise<boolean>;
  /**
   * Records a gateway webhook event id for `provider`, keyed `(provider, event_id)`, after handling
   * succeeded. Returns `true` only for the first record; a concurrent record of the same id gets
   * `false` (`INSERT … ON CONFLICT DO NOTHING`).
   */
  claimProviderEvent(provider: string, eventId: string, receivedAt: string): Promise<boolean>;
  /**
   * Atomically claims a refund for a `confirmed` payment: stamps `idempotencyKey` and returns the
   * updated payment, or `undefined` when the payment is not `confirmed` or a key is already set.
   * Takes a per-payment advisory lock so two concurrent refunds serialize and exactly one claims.
   */
  claimRefund(
    paymentId: string,
    idempotencyKey: string,
    claimedAt: string,
  ): Promise<MembershipPayment | undefined>;
  /**
   * Clears a refund claim that never reached the gateway. Matches only a still-`confirmed` payment
   * whose key is `idempotencyKey`, so a settled refund (or another request's claim) is left alone.
   */
  releaseRefundClaim(paymentId: string, idempotencyKey: string): Promise<void>;
  /**
   * Settles a claimed refund — transitions the payment to `refunded` and records the gateway's
   * refund reference — only for the claim whose `idempotencyKey` matches. Returns `true` only when
   * that guarded update matched one row.
   */
  settleRefund(
    paymentId: string,
    idempotencyKey: string,
    details: { refundedAt: string; refundReference: string },
  ): Promise<boolean>;
  /**
   * Applies a confirmed provider payment as **one unit of work**: transitions the `pending` payment
   * to `confirmed`, writes the member's access window, and appends the `membership.activated`
   * outbox event — all in a single transaction, serialized per member. Returns `true` only for the
   * caller whose conditional update matched, so a concurrent duplicate delivery (or a replay) gets
   * `false` and writes nothing.
   *
   * `build` is invoked inside the transaction with the member's **current** window, read under a
   * per-member lock, so two concurrent renewals each extend from the other's committed result
   * instead of the later write overwriting the earlier term (`P1`). It returns the record to write
   * and the optional outbox event.
   *
   * The three writes must commit together. Were the confirmation to commit alone, a crash before
   * the entitlement write would leave a confirmed payment without access, and a replay would
   * short-circuit at the `confirmed` status and never grant it
   * (`transactional-outbox-design.md` §5).
   */
  activatePayment(
    payment: MembershipPayment,
    build: (
      existing: MembershipRecord | undefined,
      confirmedAt: string,
    ) => { record: MembershipRecord; event?: OutboxEventInput },
  ): Promise<boolean>;
  setGatewayPaymentId(id: string, gatewayPaymentId: string): Promise<void>;
  listPayments(options: {
    limit: number;
    status?: MembershipPaymentStatus;
  }): Promise<MembershipPayment[]>;
  getMembership(userId: string): Promise<MembershipRecord | undefined>;
  /** Writes the member's access window; the optional `event` appends atomically (transactional outbox). */
  upsertMembership(record: MembershipRecord, event?: OutboxEventInput): Promise<void>;
  setMembershipRevoked(userId: string, revokedAt: string): Promise<void>;
  /**
   * Memberships that are still active but expire within `withinDays` of `now` — the
   * `membership_expiring` sweep's input. Revoked memberships are excluded
   * (`account-identity-hub-design.md` §5.4).
   */
  listExpiringMemberships(
    withinDays: number,
    now: Date,
  ): Promise<{ userId: string; accessEndsAt: string }[]>;
}
