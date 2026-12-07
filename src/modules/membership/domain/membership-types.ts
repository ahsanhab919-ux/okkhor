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

export type MembershipActor = { id: string; roles?: readonly string[] };

export interface MembershipRepository {
  createPayment(payment: MembershipPayment): Promise<void>;
  getPaymentById(id: string): Promise<MembershipPayment | undefined>;
  getPaymentByReference(
    provider: string,
    providerReference: string,
  ): Promise<MembershipPayment | undefined>;
  updatePayment(payment: MembershipPayment): Promise<void>;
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
