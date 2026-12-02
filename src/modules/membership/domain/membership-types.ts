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
  setGatewayPaymentId(id: string, gatewayPaymentId: string): Promise<void>;
  listPendingPaymentsByUser(userId: string): Promise<MembershipPayment[]>;
  listStalePendingPayments(olderThan: string): Promise<MembershipPayment[]>;
  listPayments(options: {
    limit: number;
    status?: MembershipPaymentStatus;
  }): Promise<MembershipPayment[]>;
  getMembership(userId: string): Promise<MembershipRecord | undefined>;
  upsertMembership(record: MembershipRecord): Promise<void>;
  setMembershipRevoked(userId: string, revokedAt: string): Promise<void>;
  /**
   * Runs `fn` against the payment identified by (provider, providerReference) inside one storage
   * unit of work. Postgres locks the row (`SELECT … FOR UPDATE`) and writes atomically; the
   * in-memory store runs `fn` directly. The caller owns the decision; the store owns atomicity — so
   * activation and refund stay storage-agnostic.
   */
  transactPayment<T>(
    provider: string,
    providerReference: string,
    fn: (payment: MembershipPayment | undefined, tx: MembershipRepository) => Promise<T>,
  ): Promise<T>;
}
