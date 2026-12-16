import { countUploadedAssets } from "@/src/modules/media/domain/media-state";
import type {
  MediaAsset,
  MediaBatch,
  MediaBatchSummary,
  MediaRepository,
  MediaStore,
} from "@/src/modules/media/domain/media-types";

declare global {
  var __okkhorMediaStore: MediaStore | undefined;
  var __okkhorMemoryMediaRepository: MediaRepository | undefined;
}

function createStore(): MediaStore {
  return {
    batches: new Map(),
    assets: new Map(),
  };
}

/** Orders the batch list newest-created first, with `id` breaking ties. */
function compareBatchesByCreatedDesc(left: MediaBatch, right: MediaBatch): number {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? 1 : -1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? 1 : -1;
}

/** Orders a batch's assets oldest-first, with `id` breaking ties — the upload order. */
function compareAssetsByCreatedAsc(left: MediaAsset, right: MediaAsset): number {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? -1 : 1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
}

function summarize(store: MediaStore, batch: MediaBatch): MediaBatchSummary {
  const assets = Array.from(store.assets.values()).filter((asset) => asset.batchId === batch.id);

  return {
    ...batch,
    assetCount: assets.length,
    uploadedCount: countUploadedAssets(assets),
  };
}

function createMemoryMediaRepository(): MediaRepository {
  return {
    async createBatch(batch, assets) {
      const store = getMediaStore();
      store.batches.set(batch.id, batch);

      for (const asset of assets) {
        store.assets.set(asset.id, asset);
      }
    },
    async getBatchById(id) {
      return getMediaStore().batches.get(id);
    },
    async listBatches(limit) {
      const store = getMediaStore();

      return Array.from(store.batches.values())
        .sort(compareBatchesByCreatedDesc)
        .slice(0, limit)
        .map((batch) => summarize(store, batch));
    },
    async listAssetsByBatchId(batchId) {
      return Array.from(getMediaStore().assets.values())
        .filter((asset) => asset.batchId === batchId)
        .sort(compareAssetsByCreatedAsc);
    },
    async getAssetById(id) {
      return getMediaStore().assets.get(id);
    },
    async updateAsset(asset) {
      getMediaStore().assets.set(asset.id, asset);
    },
    async updateBatchIfUnchanged(batch, expectedUpdatedAt) {
      const existing = getMediaStore().batches.get(batch.id);

      if (!existing || existing.updatedAt !== expectedUpdatedAt) {
        return false;
      }

      getMediaStore().batches.set(batch.id, batch);

      return true;
    },
  };
}

export function getMediaStore(): MediaStore {
  if (!globalThis.__okkhorMediaStore) {
    globalThis.__okkhorMediaStore = createStore();
  }

  return globalThis.__okkhorMediaStore;
}

export function getMemoryMediaRepository(): MediaRepository {
  if (!globalThis.__okkhorMemoryMediaRepository) {
    globalThis.__okkhorMemoryMediaRepository = createMemoryMediaRepository();
  }

  return globalThis.__okkhorMemoryMediaRepository;
}

export function resetMediaStoreForTesting() {
  globalThis.__okkhorMediaStore = createStore();
  globalThis.__okkhorMemoryMediaRepository = createMemoryMediaRepository();
}
