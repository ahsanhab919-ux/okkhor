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

export function getMemoryMembershipRepository(): MembershipRepository {
  return {
    async createPayment(payment) {
      payments.set(payment.id, payment);
      if (payment.providerReference) {
        payments.set(paymentKey(payment.provider, payment.providerReference), payment);
      }
    },
    async getPaymentByReference(provider, providerReference) {
      return payments.get(paymentKey(provider, providerReference));
    },
    async updatePayment(payment) {
      payments.set(payment.id, payment);
      if (payment.providerReference) {
        payments.set(paymentKey(payment.provider, payment.providerReference), payment);
      }
    },
    async getMembership(userId) {
      return memberships.get(userId);
    },
    async upsertMembership(record) {
      memberships.set(record.userId, record);
    },
  };
}

export function resetMembershipStoreForTesting(): void {
  payments = new Map();
  memberships = new Map();
}
