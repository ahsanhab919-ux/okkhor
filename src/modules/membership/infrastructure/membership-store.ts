import type {
  MembershipPayment,
  MembershipRecord,
  MembershipRepository,
} from "../domain/membership-types";

let paymentsById = new Map<string, MembershipPayment>();
let paymentsByReference = new Map<string, MembershipPayment>();
let memberships = new Map<string, MembershipRecord>();
let claimedWebhookEvents = new Set<string>();

function paymentKey(provider: string, providerReference: string): string {
  return `${provider}::${providerReference}`;
}

function webhookEventKey(provider: string, eventId: string): string {
  return `${provider}:${eventId}`;
}

function store(payment: MembershipPayment): void {
  paymentsById.set(payment.id, payment);
  if (payment.providerReference) {
    paymentsByReference.set(paymentKey(payment.provider, payment.providerReference), payment);
  }
}

let memoryRepository: MembershipRepository | undefined;

export function getMemoryMembershipRepository(): MembershipRepository {
  if (memoryRepository) {
    return memoryRepository;
  }

  memoryRepository = {
    async createPayment(payment) {
      store(payment);
    },
    async getPaymentById(id) {
      return paymentsById.get(id);
    },
    async getPaymentByReference(provider, providerReference) {
      return paymentsByReference.get(paymentKey(provider, providerReference));
    },
    async getLatestPaymentForUser(userId, status) {
      return [...paymentsById.values()]
        .filter((payment) => payment.userId === userId && (status ? payment.status === status : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    },
    async updatePayment(payment) {
      store(payment);
    },
    async markPaymentUnpaidIfPending(paymentId, status, updatedAt) {
      const payment = paymentsById.get(paymentId);
      if (!payment || payment.status !== "pending") {
        return false;
      }
      store({ ...payment, status, updatedAt });
      return true;
    },
    async isProviderEventProcessed(provider, eventId) {
      return claimedWebhookEvents.has(webhookEventKey(provider, eventId));
    },
    async claimProviderEvent(provider, eventId) {
      // Single-threaded: the check and the insert are not separated by an `await`, so a concurrent
      // replay of one event id cannot interleave and both be treated as first deliveries.
      const key = webhookEventKey(provider, eventId);
      if (claimedWebhookEvents.has(key)) {
        return false;
      }
      claimedWebhookEvents.add(key);
      return true;
    },
    async claimRefund(paymentId, idempotencyKey, claimedAt) {
      const payment = paymentsById.get(paymentId);
      if (!payment || payment.status !== "confirmed" || payment.refundIdempotencyKey) {
        return undefined;
      }
      const claimed = { ...payment, refundIdempotencyKey: idempotencyKey, updatedAt: claimedAt };
      store(claimed);
      return claimed;
    },
    async releaseRefundClaim(paymentId, idempotencyKey) {
      const payment = paymentsById.get(paymentId);
      if (
        !payment ||
        payment.status !== "confirmed" ||
        payment.refundIdempotencyKey !== idempotencyKey
      ) {
        return;
      }
      store({ ...payment, refundIdempotencyKey: undefined, updatedAt: new Date().toISOString() });
    },
    async settleRefund(paymentId, idempotencyKey, details) {
      const payment = paymentsById.get(paymentId);
      if (
        !payment ||
        payment.status !== "confirmed" ||
        payment.refundIdempotencyKey !== idempotencyKey
      ) {
        return false;
      }
      store({
        ...payment,
        status: "refunded",
        refundedAt: details.refundedAt,
        refundReference: details.refundReference,
        updatedAt: details.refundedAt,
      });
      return true;
    },
    async activatePayment(payment, build) {
      // Single-threaded: no `await` between the read and the writes, so the confirm, the window
      // computation, and the entitlement grant are atomic — two renewals cannot interleave. The
      // memory store is not durable, so the outbox event is ignored (the route delivers through the
      // fallback).
      const current = paymentsById.get(payment.id);
      if (!current || current.status !== "pending") {
        return false;
      }
      const { record } = build(
        memberships.get(payment.userId),
        payment.confirmedAt ?? payment.updatedAt,
      );
      store(payment);
      memberships.set(record.userId, record);
      return true;
    },
    async setGatewayPaymentId(id, gatewayPaymentId) {
      const payment = paymentsById.get(id);
      if (payment) {
        store({ ...payment, gatewayPaymentId, updatedAt: new Date().toISOString() });
      }
    },
    async listPayments({ limit, status }) {
      return [...paymentsById.values()]
        .filter((payment) => (status ? payment.status === status : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },
    async listPaymentsForUser(userId, options = {}) {
      const limit = options.limit ?? 50;
      const before = options.before;
      return [...paymentsById.values()]
        .filter(
          (payment) =>
            payment.userId === userId && (options.status ? payment.status === options.status : true),
        )
        // Newest-first by `createdAt`, `id` breaking ties — mirrors the repository's ORDER BY.
        .sort((a, b) => {
          if (a.createdAt !== b.createdAt) {
            return a.createdAt < b.createdAt ? 1 : -1;
          }
          return a.id < b.id ? 1 : -1;
        })
        // Keep only rows strictly older than the cursor, so paging never skips or repeats.
        .filter((payment) =>
          before
            ? payment.createdAt < before.createdAt ||
              (payment.createdAt === before.createdAt && payment.id < before.id)
            : true,
        )
        .slice(0, limit);
    },
    async getMembership(userId) {
      return memberships.get(userId);
    },
    async upsertMembership(record) {
      memberships.set(record.userId, record);
    },
    async setMembershipRevoked(userId, revokedAt) {
      const record = memberships.get(userId);
      if (record) {
        memberships.set(userId, { ...record, revokedAt, updatedAt: new Date().toISOString() });
      }
    },
    async setMembershipCancelAtPeriodEnd(userId, cancelAtPeriodEnd) {
      const record = memberships.get(userId);
      if (record) {
        memberships.set(userId, {
          ...record,
          cancelAtPeriodEnd: cancelAtPeriodEnd || undefined,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    async listExpiringMemberships(withinDays, now) {
      const horizon = now.getTime() + withinDays * 24 * 60 * 60 * 1000;
      return [...memberships.values()]
        .filter((record) => {
          if (record.revokedAt) return false;
          const ends = new Date(record.accessEndsAt).getTime();
          return ends > now.getTime() && ends <= horizon;
        })
        .map((record) => ({ userId: record.userId, accessEndsAt: record.accessEndsAt }));
    },
  };

  return memoryRepository;
}

export function resetMembershipStoreForTesting(): void {
  paymentsById = new Map();
  paymentsByReference = new Map();
  memberships = new Map();
  claimedWebhookEvents = new Set();
}
