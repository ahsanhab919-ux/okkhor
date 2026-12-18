// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const multiMock = {
  sRem: vi.fn().mockReturnThis(),
  sAdd: vi.fn().mockReturnThis(),
  expire: vi.fn().mockReturnThis(),
  hSet: vi.fn().mockReturnThis(),
  del: vi.fn().mockReturnThis(),
  exec: vi.fn().mockResolvedValue([]),
};

const redisClientMock = {
  isOpen: true,
  isReady: true,
  on: vi.fn(),
  once: vi.fn(),
  off: vi.fn(),
  connect: vi.fn().mockResolvedValue(undefined),
  hGet: vi.fn().mockResolvedValue(null),
  hGetAll: vi.fn().mockResolvedValue({}),
  sMembers: vi.fn().mockResolvedValue([]),
  ping: vi.fn().mockResolvedValue("PONG"),
  multi: vi.fn(() => multiMock),
};

vi.mock("redis", () => ({
  createClient: vi.fn(() => redisClientMock),
}));

import {
  checkRedisHealth,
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

describe("cache tag store (redis driver + health)", () => {
  const originalDriver = process.env.EPHEMERAL_STORAGE_DRIVER;
  const originalRedisUrl = process.env.REDIS_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    redisClientMock.isOpen = true;
    redisClientMock.isReady = true;
    redisClientMock.hGet.mockResolvedValue(null);
    redisClientMock.ping.mockResolvedValue("PONG");
    globalThis.__okkhorRedisClient = undefined;
    globalThis.__okkhorRedisConnectPromise = undefined;
  });

  afterEach(() => {
    globalThis.__okkhorRedisClient = undefined;
    globalThis.__okkhorRedisConnectPromise = undefined;

    if (originalDriver === undefined) {
      delete process.env.EPHEMERAL_STORAGE_DRIVER;
    } else {
      process.env.EPHEMERAL_STORAGE_DRIVER = originalDriver;
    }

    if (originalRedisUrl === undefined) {
      delete process.env.REDIS_URL;
    } else {
      process.env.REDIS_URL = originalRedisUrl;
    }
  });

  it("pipelines setTags with bounded TTLs via multi().exec()", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    process.env.REDIS_URL = "redis://localhost:6380";
    redisClientMock.hGet.mockResolvedValueOnce(JSON.stringify(["old:tag"]));

    const store = createCacheTagStore();
    await store.setTags("key-1", ["taxonomy:tag:climate", "list:archive"]);

    expect(redisClientMock.multi).toHaveBeenCalledTimes(1);
    expect(multiMock.sRem).toHaveBeenCalledWith("ok:cache:tag:old:tag", "key-1");
    expect(multiMock.sAdd).toHaveBeenCalledWith("ok:cache:tag:taxonomy:tag:climate", "key-1");
    expect(multiMock.sAdd).toHaveBeenCalledWith("ok:cache:tag:list:archive", "key-1");
    expect(multiMock.expire).toHaveBeenCalledWith("ok:cache:meta:key-1", 604800);
    expect(multiMock.exec).toHaveBeenCalledTimes(1);
  });

  it("pipelines forget via multi().exec()", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    process.env.REDIS_URL = "redis://localhost:6380";
    redisClientMock.hGet.mockResolvedValueOnce(JSON.stringify(["tag:1"]));

    const store = createCacheTagStore();
    await store.forget("key-1");

    expect(multiMock.sRem).toHaveBeenCalledWith("ok:cache:tag:tag:1", "key-1");
    expect(multiMock.del).toHaveBeenCalledWith("ok:cache:meta:key-1");
    expect(multiMock.exec).toHaveBeenCalledTimes(1);
  });

  it("reports memory, connected, and degraded from checkRedisHealth without throwing", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "memory";
    expect(await checkRedisHealth()).toBe("memory");

    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    process.env.REDIS_URL = "redis://localhost:6380";
    expect(await checkRedisHealth()).toBe("connected");

    redisClientMock.ping.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    expect(await checkRedisHealth()).toBe("degraded");
  });
});
