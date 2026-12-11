// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createCacheTagStore,
  resetCacheTagStoreForTesting,
} from "@/src/modules/platform/infrastructure/cache-handler/redis-cache-store";

/**
 * Exercises the memory driver (the dev/test fallback the handler uses when Redis is absent, §6.2).
 * The Redis driver shares the same contract, so this pins the tag/metadata/reverse-index behaviour
 * without a live server.
 */
describe("cache tag store (memory driver)", () => {
  const originalDriver = process.env.EPHEMERAL_STORAGE_DRIVER;

  beforeEach(() => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "memory";
    resetCacheTagStoreForTesting();
  });

  afterEach(() => {
    resetCacheTagStoreForTesting();

    if (originalDriver === undefined) {
      delete process.env.EPHEMERAL_STORAGE_DRIVER;
    } else {
      process.env.EPHEMERAL_STORAGE_DRIVER = originalDriver;
    }
  });

  it("records a key under each tag so keysForTag and keysForSurrogate both resolve it", async () => {
    const store = createCacheTagStore();
    await store.setTags("key-1", ["taxonomy:tag:climate", "list:archive"]);

    expect(await store.getTags("key-1")).toEqual(["taxonomy:tag:climate", "list:archive"]);
    expect(await store.keysForTag("taxonomy:tag:climate")).toEqual(["key-1"]);
    expect(await store.keysForSurrogate("taxonomy:tag:climate")).toEqual(["key-1"]);
    expect(await store.keysForTag("list:archive")).toEqual(["key-1"]);
  });

  it("forget removes the key from every tag index and drops its metadata", async () => {
    const store = createCacheTagStore();
    await store.setTags("key-1", ["taxonomy:tag:climate"]);

    await store.forget("key-1");

    expect(await store.keysForTag("taxonomy:tag:climate")).toEqual([]);
    expect(await store.getTags("key-1")).toEqual([]);
    expect(await store.getMetadata("key-1")).toBeUndefined();
  });

  it("reconciles stale membership when a key's tag set shrinks", async () => {
    const store = createCacheTagStore();
    await store.setTags("key-1", ["a", "b"]);

    await store.setTags("key-1", ["b"]);

    expect(await store.keysForTag("a")).toEqual([]);
    expect(await store.keysForTag("b")).toEqual(["key-1"]);
  });

  it("round-trips metadata (lastModified + tags)", async () => {
    const store = createCacheTagStore();
    await store.setMetadata("key-1", { lastModified: 1_733_000_000_000, tags: ["item:1"] });

    expect(await store.getMetadata("key-1")).toEqual({ lastModified: 1_733_000_000_000, tags: ["item:1"] });
  });

  it("keeps the lastModified written by setMetadata when setTags follows (the handler's write order)", async () => {
    const store = createCacheTagStore();
    await store.setMetadata("key-1", { lastModified: 1_733_000_000_000, tags: ["item:1"] });

    await store.setTags("key-1", ["item:1"]);

    expect(await store.getMetadata("key-1")).toEqual({ lastModified: 1_733_000_000_000, tags: ["item:1"] });
    expect(await store.keysForTag("item:1")).toEqual(["key-1"]);
  });
});
