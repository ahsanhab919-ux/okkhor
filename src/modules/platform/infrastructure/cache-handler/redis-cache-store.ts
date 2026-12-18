import { createClient } from "redis";

/**
 * The Redis side of the custom cache handler (`cacheable-public-surface.md` §6.1): the tag set per
 * cache key, the last-modified/age metadata, and the `surrogateKey -> [cacheKey]` reverse index the
 * Phase 5 purge resolves URLs from. It reuses the same lazy-client pattern as `ephemeral-store.ts`
 * (a global client, `REDIS_URL`, the 2s connect timeout, the memory fallback), so there is one
 * connection and one degradation story: Redis down means ISR falls back to uncached rendering and
 * tags degrade to TTLs (§6.2).
 */
export type CacheEntryMetadata = { lastModified: number; tags: readonly string[] };

export type CacheTagStore = {
  /** Records the tags a cache key holds and appends the key to each tag's reverse-index set. */
  setTags(cacheKey: string, tags: readonly string[]): Promise<void>;
  /** The tags a cache key currently holds. */
  getTags(cacheKey: string): Promise<string[]>;
  /** Every cache key that holds a given surrogate key (the reverse index the purge reads). */
  keysForSurrogate(surrogateKey: string): Promise<string[]>;
  /** The keys a `revalidateTag` must invalidate. */
  keysForTag(tag: string): Promise<string[]>;
  /** Drops a cache key from every index (used by the reconciliation sweep and by `reset`). */
  forget(cacheKey: string): Promise<void>;
  getMetadata(cacheKey: string): Promise<CacheEntryMetadata | undefined>;
  setMetadata(cacheKey: string, metadata: CacheEntryMetadata): Promise<void>;
};

type CacheStorageDriver = "auto" | "memory" | "redis";

declare global {
  var __okkhorRedisClient: ReturnType<typeof createClient> | undefined;
  var __okkhorRedisConnectPromise: Promise<unknown> | undefined;
  var __okkhorMemoryCacheTagStore: CacheTagStore | undefined;
}

const META_PREFIX = "ok:cache:meta:";
const TAG_PREFIX = "ok:cache:tag:";
const CACHE_META_TTL_SECONDS = 60 * 60 * 24 * 7;
const REDIS_PING_TIMEOUT_MS = 1500;

function getDriver(): CacheStorageDriver {
  const driver = process.env.EPHEMERAL_STORAGE_DRIVER;

  if (driver === "memory" || driver === "redis") {
    return driver;
  }

  return "auto";
}

function metaKey(cacheKey: string): string {
  return `${META_PREFIX}${cacheKey}`;
}

function tagKey(tag: string): string {
  return `${TAG_PREFIX}${tag}`;
}

async function getRedisClient() {
  const url = process.env.REDIS_URL;

  if (!url) {
    throw new Error("REDIS_URL is required when the cache tag store runs on Redis.");
  }

  let client = globalThis.__okkhorRedisClient;

  if (!client) {
    client = createClient({
      url,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: (retries) => Math.min(retries * 100, 2000),
      },
    });
    client.on("error", (error) => {
      console.error("[redis] Cache tag store client error.", error);
    });
    globalThis.__okkhorRedisClient = client;
  }

  if (!client.isOpen) {
    if (!globalThis.__okkhorRedisConnectPromise) {
      globalThis.__okkhorRedisConnectPromise = client.connect().finally(() => {
        globalThis.__okkhorRedisConnectPromise = undefined;
      });
    }

    await globalThis.__okkhorRedisConnectPromise;
  }

  return client;
}

type MemoryEntry = { lastModified: number; tags: string[]; indexedTags: string[] };

/** The memory driver: the dev/test fallback, holding the same fields the Redis hash stores. */
function createMemoryCacheTagStore(): CacheTagStore {
  const entries = new Map<string, MemoryEntry>();
  const reverseIndex = new Map<string, Set<string>>();

  function removeFromIndex(cacheKey: string, tag: string) {
    reverseIndex.get(tag)?.delete(cacheKey);
  }

  return {
    async setTags(cacheKey, tags) {
      const entry = entries.get(cacheKey);
      const previous = new Set(entry?.indexedTags ?? []);
      const next = new Set(tags);

      for (const tag of previous) {
        if (!next.has(tag)) {
          removeFromIndex(cacheKey, tag);
        }
      }

      for (const tag of next) {
        const members = reverseIndex.get(tag) ?? new Set<string>();
        members.add(cacheKey);
        reverseIndex.set(tag, members);
      }

      entries.set(cacheKey, {
        lastModified: entry?.lastModified ?? Date.now() / 1000,
        tags: [...next],
        indexedTags: [...next],
      });
    },
    async getTags(cacheKey) {
      return entries.get(cacheKey)?.tags ?? [];
    },
    async keysForSurrogate(surrogateKey) {
      return [...(reverseIndex.get(surrogateKey) ?? [])];
    },
    async keysForTag(tag) {
      return [...(reverseIndex.get(tag) ?? [])];
    },
    async forget(cacheKey) {
      for (const tag of entries.get(cacheKey)?.indexedTags ?? []) {
        removeFromIndex(cacheKey, tag);
      }

      entries.delete(cacheKey);
    },
    async getMetadata(cacheKey) {
      const entry = entries.get(cacheKey);

      return entry ? { lastModified: entry.lastModified, tags: entry.tags } : undefined;
    },
    async setMetadata(cacheKey, metadata) {
      const entry = entries.get(cacheKey);
      entries.set(cacheKey, {
        lastModified: metadata.lastModified,
        tags: [...metadata.tags],
        indexedTags: entry?.indexedTags ?? [],
      });
    },
  };
}

/** The Redis driver: one hash per cache key (`ok:cache:meta:<cacheKey>`), one set per tag. */
function createRedisCacheTagStore(): CacheTagStore {
  return {
    async setTags(cacheKey, tags) {
      const client = await getRedisClient();
      const stored = await client.hGet(metaKey(cacheKey), "indexedTags");
      const previous = new Set<string>(stored ? (JSON.parse(stored) as string[]) : []);
      const next = new Set(tags);

      const multi = client.multi();

      for (const tag of previous) {
        if (!next.has(tag)) {
          multi.sRem(tagKey(tag), cacheKey);
        }
      }

      for (const tag of next) {
        multi.sAdd(tagKey(tag), cacheKey);
        multi.expire(tagKey(tag), CACHE_META_TTL_SECONDS);
      }

      multi.hSet(metaKey(cacheKey), {
        tags: JSON.stringify([...next]),
        indexedTags: JSON.stringify([...next]),
      });
      multi.expire(metaKey(cacheKey), CACHE_META_TTL_SECONDS);
      await multi.exec();
    },
    async getTags(cacheKey) {
      const client = await getRedisClient();
      const stored = await client.hGet(metaKey(cacheKey), "tags");

      return stored ? (JSON.parse(stored) as string[]) : [];
    },
    async keysForSurrogate(surrogateKey) {
      const client = await getRedisClient();

      return client.sMembers(tagKey(surrogateKey));
    },
    async keysForTag(tag) {
      const client = await getRedisClient();

      return client.sMembers(tagKey(tag));
    },
    async forget(cacheKey) {
      const client = await getRedisClient();
      const stored = await client.hGet(metaKey(cacheKey), "indexedTags");
      const multi = client.multi();

      for (const tag of stored ? (JSON.parse(stored) as string[]) : []) {
        multi.sRem(tagKey(tag), cacheKey);
      }

      multi.del(metaKey(cacheKey));
      await multi.exec();
    },
    async getMetadata(cacheKey) {
      const client = await getRedisClient();
      const hash = await client.hGetAll(metaKey(cacheKey));

      if (!hash.lastModified) {
        return undefined;
      }

      return {
        lastModified: Number(hash.lastModified),
        tags: hash.tags ? (JSON.parse(hash.tags) as string[]) : [],
      };
    },
    async setMetadata(cacheKey, metadata) {
      const client = await getRedisClient();
      const multi = client.multi();
      multi.hSet(metaKey(cacheKey), {
        lastModified: String(metadata.lastModified),
        tags: JSON.stringify([...metadata.tags]),
      });
      multi.expire(metaKey(cacheKey), CACHE_META_TTL_SECONDS);
      await multi.exec();
    },
  };
}

export type RedisHealthStatus = "connected" | "degraded" | "memory";

/** Advisory Redis health check for `/api/health/ready`; never throws because Redis is fail-open. */
export async function checkRedisHealth(): Promise<RedisHealthStatus> {
  const driver = getDriver();

  if (driver === "memory") {
    return "memory";
  }

  if (driver !== "redis" && (process.env.NODE_ENV === "test" || !process.env.REDIS_URL)) {
    return "memory";
  }

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const pong = await Promise.race([
      getRedisClient().then((client) => client.ping()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Redis ping timed out")), REDIS_PING_TIMEOUT_MS);
      }),
    ]);

    return pong === "PONG" ? "connected" : "degraded";
  } catch {
    return "degraded";
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function getMemoryCacheTagStore(): CacheTagStore {
  if (!globalThis.__okkhorMemoryCacheTagStore) {
    globalThis.__okkhorMemoryCacheTagStore = createMemoryCacheTagStore();
  }

  return globalThis.__okkhorMemoryCacheTagStore;
}

export function createCacheTagStore(): CacheTagStore {
  const driver = getDriver();

  if (driver === "memory") {
    return getMemoryCacheTagStore();
  }

  if (driver === "redis") {
    return createRedisCacheTagStore();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryCacheTagStore();
  }

  // Redis is optional by design: without REDIS_URL the handler degrades to uncached rendering (§6.2).
  if (process.env.REDIS_URL) {
    return createRedisCacheTagStore();
  }

  return getMemoryCacheTagStore();
}

export function resetCacheTagStoreForTesting() {
  globalThis.__okkhorMemoryCacheTagStore = createMemoryCacheTagStore();
}
