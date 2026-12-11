import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

/**
 * Artifact bytes for the cache handler (`cacheable-public-surface.md` §6.1). ISR HTML is Next's own
 * output, relocated to R2 — never a hand-written template — so there is no second renderer and no
 * divergence risk. It reuses the media module's `ObjectStore` (R2 in production, the memory store in
 * tests) under a reserved `cache/` prefix.
 */
const PREFIX = "cache";

export type CacheBlobStore = {
  get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** The raw HTML the edge Worker streams (§6.1); the key is `deliveryObjectKey(pagePath)`. */
  getDelivery(key: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined>;
  putDelivery(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  removeDelivery(key: string): Promise<void>;
};

function objectKey(key: string): string {
  return `${PREFIX}/${key}`;
}

export function createCacheBlobStore(): CacheBlobStore {
  return {
    get: (key) => getObjectStore().getObject(objectKey(key)),
    put: (key, bytes, contentType) => getObjectStore().putObject(objectKey(key), bytes, contentType),
    remove: (key) => getObjectStore().remove(objectKey(key)),
    // The delivery key already carries the reserved prefix (`edge-delivery.ts`), so it is used as-is:
    // the Worker recomputes the identical key and must not have a second prefix applied here.
    getDelivery: (key) => getObjectStore().getObject(key),
    putDelivery: (key, bytes, contentType) => getObjectStore().putObject(key, bytes, contentType),
    removeDelivery: (key) => getObjectStore().remove(key),
  };
}
