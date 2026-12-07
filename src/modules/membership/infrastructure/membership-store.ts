import type {
  MembershipPayment,
  MembershipRecord,
  MembershipRepository,
} from "../domain/membership-types";

let paymentsById = new Map<string, MembershipPayment>();
let paymentsByReference = new Map<string, MembershipPayment>();
let memberships = new Map<string, MembershipRecord>();

function paymentKey(provider: string, providerReference: string): string {
  return `${provider}::${providerReference}`;
}

function store(payment: MembershipPayment): void {
  paymentsById.set(payment.id, payment);
  if (payment.providerReference) {
    paymentsByReference.set(paymentKey(payment.provider, payment.providerReference), payment);
  }
}

export function getMemoryMembershipRepository(): MembershipRepository {
  return {
    async createPayment(payment) {
      store(payment);
    },
    async getPaymentById(id) {
      return paymentsById.get(id);
    },
    async getPaymentByReference(provider, providerReference) {
      return paymentsByReference.get(paymentKey(provider, providerReference));
    },
    async updatePayment(payment) {
      store(payment);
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
}

export function resetMembershipStoreForTesting(): void {
  paymentsById = new Map();
  paymentsByReference = new Map();
  memberships = new Map();
}
