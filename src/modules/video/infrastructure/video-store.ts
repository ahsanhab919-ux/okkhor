import type { VideoProduction, VideoRepository, VideoStore } from "@/src/modules/video/domain/video-types";

declare global {
  var __okkhorVideoStore: VideoStore | undefined;
  var __okkhorMemoryVideoRepository: VideoRepository | undefined;
}

function createStore(): VideoStore {
  return {
    productions: [],
  };
}

function createMemoryVideoRepository(): VideoRepository {
  return {
    async createProduction(production) {
      getVideoStore().productions.push(production);

      return production;
    },
    async listProductions() {
      return [...getVideoStore().productions];
    },
    async updateProductionStatus(id, status, updatedAt) {
      const production = getVideoStore().productions.find((candidate) => candidate.id === id);

      if (!production) {
        return undefined;
      }

      production.status = status;
      production.updatedAt = updatedAt;

      return production;
    },
  };
}

export function getVideoStore(): VideoStore {
  if (!globalThis.__okkhorVideoStore) {
    globalThis.__okkhorVideoStore = createStore();
  }

  return globalThis.__okkhorVideoStore;
}

export function getMemoryVideoRepository(): VideoRepository {
  if (!globalThis.__okkhorMemoryVideoRepository) {
    globalThis.__okkhorMemoryVideoRepository = createMemoryVideoRepository();
  }

  return globalThis.__okkhorMemoryVideoRepository;
}

export function resetVideoStoreForTesting() {
  globalThis.__okkhorVideoStore = createStore();
  globalThis.__okkhorMemoryVideoRepository = createMemoryVideoRepository();
}
