import { writeFile } from "node:fs/promises";

import type {
  ObjectBody,
  ObjectMetadata,
  ObjectStore,
  PresignedUploadInput,
  PresignedUrl,
} from "@/src/modules/media/domain/media-types";

/**
 * The memory object store: the dev/test driver for the object-storage port. It keeps byte content
 * for objects written through `putObject` and the byte size of "uploaded" objects, and the
 * `simulateUpload` helper stands in for the browser's direct `PUT` so a test can drive the
 * verify-then-publish flow end to end.
 */
export type MemoryObjectStore = ObjectStore & {
  simulateUpload(key: string, sizeBytes: number): void;
  has(key: string): boolean;
};

type StoredObject = {
  bytes: Uint8Array;
  contentType: string;
  sizeBytes: number;
};

declare global {
  var __okkhorMemoryObjectStore: MemoryObjectStore | undefined;
}

function buildMemoryUrl(key: string): string {
  return `memory://object-store/${key}`;
}

export function createMemoryObjectStore(): MemoryObjectStore {
  const objects = new Map<string, StoredObject>();

  return {
    async presignPut(input: PresignedUploadInput): Promise<PresignedUrl> {
      return { url: buildMemoryUrl(input.key), expiresIn: input.expiresInSeconds };
    },
    async presignGet(key, expiresInSeconds) {
      return { url: buildMemoryUrl(key), expiresIn: expiresInSeconds };
    },
    async getObject(key): Promise<ObjectBody | undefined> {
      const stored = objects.get(key);

      return stored ? { bytes: stored.bytes, contentType: stored.contentType } : undefined;
    },
    async downloadToFile(key, destPath) {
      const stored = objects.get(key);

      if (!stored) {
        return false;
      }

      await writeFile(destPath, stored.bytes);

      return true;
    },
    async putObject(key, bytes, contentType) {
      objects.set(key, { bytes, contentType, sizeBytes: bytes.byteLength });
    },
    async head(key): Promise<ObjectMetadata | undefined> {
      const stored = objects.get(key);

      return stored ? { sizeBytes: stored.sizeBytes } : undefined;
    },
    async remove(key) {
      objects.delete(key);
    },
    async removePrefix(prefix) {
      for (const key of [...objects.keys()]) {
        if (key.startsWith(prefix)) {
          objects.delete(key);
        }
      }
    },
    publicUrl() {
      return undefined;
    },
    simulateUpload(key, sizeBytes) {
      objects.set(key, { bytes: new Uint8Array(0), contentType: "application/octet-stream", sizeBytes });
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
