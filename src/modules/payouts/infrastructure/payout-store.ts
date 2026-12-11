import type {
  PayoutRepository,
  PayoutRequest,
  PayoutStore,
} from "@/src/modules/payouts/domain/payout-types";

declare global {
  var __okkhorPayoutStore: PayoutStore | undefined;
  var __okkhorMemoryPayoutRepository: PayoutRepository | undefined;
}

function createStore(): PayoutStore {
  return {
    requests: [],
  };
}

function createMemoryPayoutRepository(): PayoutRepository {
  return {
    async createRequest(request) {
      getPayoutStore().requests.push(request);

      return request;
    },
    async listRequests() {
      return [...getPayoutStore().requests];
    },
    async listRequestsByScholar(scholarId) {
      return getPayoutStore().requests.filter((request) => request.scholarId === scholarId);
    },
    async updateRequestStatus(id, status, decidedBy, decidedAt, note) {
      const request = getPayoutStore().requests.find((candidate) => candidate.id === id);

      if (!request) {
        return undefined;
      }

      request.status = status;
      request.decidedBy = decidedBy;
      request.decidedAt = decidedAt;
      request.updatedAt = decidedAt;

      if (note !== undefined) {
        request.note = note;
      }

      return request;
    },
  };
}

export function getPayoutStore(): PayoutStore {
  if (!globalThis.__okkhorPayoutStore) {
    globalThis.__okkhorPayoutStore = createStore();
  }

  return globalThis.__okkhorPayoutStore;
}

export function getMemoryPayoutRepository(): PayoutRepository {
  if (!globalThis.__okkhorMemoryPayoutRepository) {
    globalThis.__okkhorMemoryPayoutRepository = createMemoryPayoutRepository();
  }

  return globalThis.__okkhorMemoryPayoutRepository;
}

export function resetPayoutStoreForTesting() {
  globalThis.__okkhorPayoutStore = createStore();
  globalThis.__okkhorMemoryPayoutRepository = createMemoryPayoutRepository();
}
