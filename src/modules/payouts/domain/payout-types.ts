import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The withdrawal channels a scholar may be paid through, as a closed set: bKash, Nagad, and BEFTN
 * (the Bangladesh Electronic Funds Transfer Network). Every payout is an outflow to a scholar, so its
 * amount is always positive — the counterpart to the payments module's revenue inflows.
 */
export const PAYOUT_METHODS = ["bkash", "nagad", "beftn"] as const;

export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

/**
 * A payout request's lifecycle. A scholar opens it as `requested`; an administrator then advances it
 * to `approved`, marks it `paid` once the transfer clears, or `rejected` if it is declined.
 */
export const PAYOUT_STATUSES = ["requested", "approved", "paid", "rejected"] as const;

export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

/**
 * One withdrawal request in the payout queue: the scholar asking to be paid, the destination account,
 * and the decision trail. Its identity is a surrogate `id`; `decidedBy`/`decidedAt` record which
 * administrator last acted on it.
 */
export type PayoutRequest = {
  id: string;
  scholarId: string;
  /** The requested amount in whole BDT taka; always a positive integer. */
  amount: number;
  method: PayoutMethod;
  accountReference: string;
  status: PayoutStatus;
  note?: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  updatedAt: string;
};

/**
 * The acting user, passed into payout use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type PayoutActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The withdrawal-request payload as received. */
export type RequestPayoutInput = {
  amount: number;
  method: PayoutMethod;
  accountReference: string;
};

/** The decision payload as received, naming the request to decide and its new status. */
export type DecidePayoutInput = {
  id: string;
  status: Exclude<PayoutStatus, "requested">;
  note?: string;
};

/** The payout-queue read: an optional page size, clamped by the service. */
export type ListPayoutRequestsInput = {
  limit?: number;
};

export type PayoutRepository = {
  /** Persists a new request. Returns the stored record. */
  createRequest(request: PayoutRequest): Promise<PayoutRequest>;
  /** Up to `limit` requests across the whole queue, newest first. */
  listRequests(limit: number): Promise<PayoutRequest[]>;
  /** Up to `limit` of one scholar's requests, newest first. */
  listRequestsByScholar(scholarId: string, limit: number): Promise<PayoutRequest[]>;
  /**
   * Applies a decision: the new status, the deciding administrator, the decision time, and an
   * optional note. Returns the stored record, or `undefined` when no such request exists.
   */
  updateRequestStatus(
    id: string,
    status: PayoutStatus,
    decidedBy: string,
    decidedAt: string,
    note?: string,
  ): Promise<PayoutRequest | undefined>;
};

export type PayoutStore = {
  requests: PayoutRequest[];
};
