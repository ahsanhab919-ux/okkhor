import { resolveMediaObjectDriver, resolveR2Config, type R2Config } from "@/src/modules/media/domain/media-config";
import type { ObjectStore } from "@/src/modules/media/domain/media-types";

import { getMemoryObjectStore, resetMemoryObjectStoreForTesting } from "./memory-object-store";
import { createR2ObjectStore } from "./r2-object-store";

let r2ObjectStore: ObjectStore | undefined;

function getR2ObjectStore(config: R2Config): ObjectStore {
  if (!r2ObjectStore) {
    r2ObjectStore = createR2ObjectStore(config);
  }

  return r2ObjectStore;
}

/**
 * Resolves the object store (`ADR-003`): `memory` and `r2` force a driver; `auto` uses memory in
 * tests and whenever R2 is unconfigured, and R2 when a complete R2 configuration is present.
 */
export function getObjectStore(): ObjectStore {
  const driver = resolveMediaObjectDriver();

  if (driver === "memory") {
    return getMemoryObjectStore();
  }

  if (driver === "r2") {
    const config = resolveR2Config();

    if (!config) {
      throw new Error(
        "Media object storage misconfiguration: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET are required when MEDIA_OBJECT_DRIVER=r2.",
      );
    }

    return getR2ObjectStore(config);
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryObjectStore();
  }

  const config = resolveR2Config();

  if (config) {
    return getR2ObjectStore(config);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Media object storage misconfiguration: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET are required in production.",
    );
  }

  return getMemoryObjectStore();
}

export function resetObjectStoreForTesting() {
  r2ObjectStore = undefined;
  resetMemoryObjectStoreForTesting();
}
