import type {
  MembershipPayment,
  MembershipRecord,
  MembershipRepository,
} from "../domain/membership-types";

let payments = new Map<string, MembershipPayment>();
let memberships = new Map<string, MembershipRecord>();

function paymentKey(provider: string, providerReference: string): string {
  return `${provider}::${providerReference}`;
}

function store(payment: MembershipPayment): void {
  payments.set(payment.id, payment);
  if (payment.providerReference) {
    payments.set(paymentKey(payment.provider, payment.providerReference), payment);
  }
}

function allPayments(): MembershipPayment[] {
  return [...new Map([...payments.values()].map((payment) => [payment.id, payment])).values()];
}

export function getMemoryMembershipRepository(): MembershipRepository {
  return {
    async createPayment(payment) {
      store(payment);
    },
    async getPaymentById(id) {
      return payments.get(id);
    },
    async getPaymentByReference(provider, providerReference) {
      return payments.get(paymentKey(provider, providerReference));
    },
    async updatePayment(payment) {
      store(payment);
    },
    async setGatewayPaymentId(id, gatewayPaymentId) {
      const payment = payments.get(id);
      if (payment) {
        store({ ...payment, gatewayPaymentId, updatedAt: new Date().toISOString() });
      }
    },
    async listPendingPaymentsByUser(userId) {
      return allPayments()
        .filter((payment) => payment.userId === userId && payment.status === "pending")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async listStalePendingPayments(olderThan) {
      return allPayments()
        .filter((payment) => payment.status === "pending" && payment.createdAt < olderThan)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async listPayments({ limit, status }) {
      return allPayments()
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
    async transactPayment(provider, providerReference, fn) {
      // Single-threaded store: the callback runs against the live maps, no lock required.
      const self = getMemoryMembershipRepository();
      return fn(await self.getPaymentByReference(provider, providerReference), self);
    },
  };
}

export function resetMembershipStoreForTesting(): void {
  payments = new Map();
  memberships = new Map();
}
