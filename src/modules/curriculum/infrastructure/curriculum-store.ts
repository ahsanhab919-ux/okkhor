import type {
  CurriculumRepository,
  CurriculumStatus,
  CurriculumStatusCount,
  CurriculumStore,
} from "@/src/modules/curriculum/domain/curriculum-types";

declare global {
  var __okkhorCurriculumStore: CurriculumStore | undefined;
  var __okkhorMemoryCurriculumRepository: CurriculumRepository | undefined;
}

function createStore(): CurriculumStore {
  return {
    units: [],
  };
}

function createMemoryCurriculumRepository(): CurriculumRepository {
  return {
    async createUnit(unit) {
      getCurriculumStore().units.push(unit);

      return unit;
    },
    async listUnits() {
      return [...getCurriculumStore().units];
    },
    async countUnitsByStatus() {
      const counts = new Map<CurriculumStatus, number>();

      for (const unit of getCurriculumStore().units) {
        counts.set(unit.status, (counts.get(unit.status) ?? 0) + 1);
      }

      return Array.from(counts, ([status, count]): CurriculumStatusCount => ({ status, count }));
    },
    async updateUnitStatus(id, status, updatedAt) {
      const unit = getCurriculumStore().units.find((entry) => entry.id === id);

      if (!unit) {
        return undefined;
      }

      unit.status = status;
      unit.updatedAt = updatedAt;

      return unit;
    },
  };
}

export function getCurriculumStore(): CurriculumStore {
  if (!globalThis.__okkhorCurriculumStore) {
    globalThis.__okkhorCurriculumStore = createStore();
  }

  return globalThis.__okkhorCurriculumStore;
}

export function getMemoryCurriculumRepository(): CurriculumRepository {
  if (!globalThis.__okkhorMemoryCurriculumRepository) {
    globalThis.__okkhorMemoryCurriculumRepository = createMemoryCurriculumRepository();
  }

  return globalThis.__okkhorMemoryCurriculumRepository;
}

export function resetCurriculumStoreForTesting() {
  globalThis.__okkhorCurriculumStore = createStore();
  globalThis.__okkhorMemoryCurriculumRepository = createMemoryCurriculumRepository();
}
