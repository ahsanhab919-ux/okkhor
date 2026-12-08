import type { RevenueEntry, RevenueRepository, RevenueStore } from "@/src/modules/payments/domain/payment-types";

declare global {
  var __okkhorRevenueStore: RevenueStore | undefined;
  var __okkhorMemoryRevenueRepository: RevenueRepository | undefined;
}

function createStore(): RevenueStore {
  return {
    entries: [],
  };
}

function createMemoryRevenueRepository(): RevenueRepository {
  return {
    async createEntry(entry) {
      getRevenueStore().entries.push(entry);

      return entry;
    },
    async listEntries() {
      return [...getRevenueStore().entries];
    },
    async listEntriesByScholar(scholarId) {
      return getRevenueStore().entries.filter((entry) => entry.attributedScholarId === scholarId);
    },
    async updateEntryStatus(id, status, updatedAt) {
      const entry = getRevenueStore().entries.find((candidate) => candidate.id === id);

      if (!entry) {
        return undefined;
      }

      entry.status = status;
      entry.updatedAt = updatedAt;

      return entry;
    },
  };
}

export function getRevenueStore(): RevenueStore {
  if (!globalThis.__okkhorRevenueStore) {
    globalThis.__okkhorRevenueStore = createStore();
  }

  return globalThis.__okkhorRevenueStore;
}

export function getMemoryRevenueRepository(): RevenueRepository {
  if (!globalThis.__okkhorMemoryRevenueRepository) {
    globalThis.__okkhorMemoryRevenueRepository = createMemoryRevenueRepository();
  }

  return globalThis.__okkhorMemoryRevenueRepository;
}

export function resetRevenueStoreForTesting() {
  globalThis.__okkhorRevenueStore = createStore();
  globalThis.__okkhorMemoryRevenueRepository = createMemoryRevenueRepository();
}
