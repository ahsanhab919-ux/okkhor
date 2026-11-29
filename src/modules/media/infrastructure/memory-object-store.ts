import type {
  ObjectMetadata,
  ObjectStore,
  PresignedUploadInput,
  PresignedUrl,
} from "@/src/modules/media/domain/media-types";

/**
 * The memory object store: the dev/test driver for the object-storage port. It keeps only the
 * metadata of "uploaded" objects in a process-global map — the bytes are never stored — and the
 * `simulateUpload` helper stands in for the browser's direct `PUT` so a test can drive the
 * verify-then-publish flow end to end.
 */
export type MemoryObjectStore = ObjectStore & {
  simulateUpload(key: string, sizeBytes: number): void;
  has(key: string): boolean;
};

declare global {
  var __okkhorMemoryObjectStore: MemoryObjectStore | undefined;
}

function buildMemoryUrl(key: string): string {
  return `memory://object-store/${key}`;
}

export function createMemoryObjectStore(): MemoryObjectStore {
  const objects = new Map<string, ObjectMetadata>();

  return {
    async presignPut(input: PresignedUploadInput): Promise<PresignedUrl> {
      return { url: buildMemoryUrl(input.key), expiresIn: input.expiresInSeconds };
    },
    async presignGet(key, expiresInSeconds) {
      return { url: buildMemoryUrl(key), expiresIn: expiresInSeconds };
    },
    async head(key) {
      return objects.get(key);
    },
    async remove(key) {
      objects.delete(key);
    },
    publicUrl() {
      return undefined;
    },
    simulateUpload(key, sizeBytes) {
      objects.set(key, { sizeBytes });
    },
    has(key) {
      return objects.has(key);
    },
  };
}

export function getMemoryObjectStore(): MemoryObjectStore {
  if (!globalThis.__okkhorMemoryObjectStore) {
    globalThis.__okkhorMemoryObjectStore = createMemoryObjectStore();
  }

  return globalThis.__okkhorMemoryObjectStore;
}

export function resetMemoryObjectStoreForTesting() {
  globalThis.__okkhorMemoryObjectStore = createMemoryObjectStore();
}
