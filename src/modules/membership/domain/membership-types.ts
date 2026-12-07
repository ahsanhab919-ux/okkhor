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
   * Atomically transitions a `pending` payment to `confirmed`, returning `true` only for the caller
   * that actually made the change. This is the guard that keeps two concurrent deliveries of one
   * provider event from double-activating: the loser matches no row (it is already `confirmed`) and
   * gets `false`, so it writes no membership.
   */
  confirmPendingPayment(payment: MembershipPayment): Promise<boolean>;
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
