import { createClient } from "redis";

/**
 * Redis is adopted for cache and ephemeral state, and only for that (ADR-005).
 * Every key class reachable through this boundary must be short-lived and safely
 * reconstructible, and losing the store must degrade behaviour rather than lose data.
 */
export type EphemeralStore = {
  /**
   * Atomically increments a counter and applies the window TTL on first use.
   * The returned value is the count after incrementing.
   */
  increment(key: string, windowSeconds: number): Promise<number>;
  /**
   * Reads a counter without changing it: the current count, or `0` when the key is absent or its
   * window has lapsed. Used to *enforce* an already-recorded limit (a burned handle) rather than to
   * spend a new attempt.
   */
  read(key: string): Promise<number>;
};

type EphemeralStorageDriver = "auto" | "memory" | "redis";

type MemoryCounter = {
  count: number;
  expiresAt: number;
};

declare global {
  var __okkhorMemoryEphemeralStore: EphemeralStore | undefined;
  var __okkhorRedisClient: ReturnType<typeof createClient> | undefined;
  var __okkhorRedisConnectPromise: Promise<unknown> | undefined;
}

const MEMORY_COUNTER_PRUNE_THRESHOLD = 1000;

function getDriver(): EphemeralStorageDriver {
  const driver = process.env.EPHEMERAL_STORAGE_DRIVER;

  if (driver === "memory" || driver === "redis") {
    return driver;
  }

  return "auto";
}

function createMemoryCounterStore(): EphemeralStore {
  const counters = new Map<string, MemoryCounter>();

  function pruneExpired(now: number) {
    for (const [entryKey, entry] of counters) {
      if (entry.expiresAt <= now) {
        counters.delete(entryKey);
      }
    }
  }

  return {
    async increment(key, windowSeconds) {
      const now = Date.now();

      if (counters.size >= MEMORY_COUNTER_PRUNE_THRESHOLD) {
        pruneExpired(now);
      }

      const existing = counters.get(key);

      if (!existing || existing.expiresAt <= now) {
        const counter: MemoryCounter = { count: 1, expiresAt: now + windowSeconds * 1000 };
        counters.set(key, counter);

        return counter.count;
      }

      existing.count += 1;

      return existing.count;
    },
    async read(key) {
      const existing = counters.get(key);

      if (!existing || existing.expiresAt <= Date.now()) {
        return 0;
      }

      return existing.count;
    },
  };
}

function getMemoryEphemeralStore(): EphemeralStore {
  if (!globalThis.__okkhorMemoryEphemeralStore) {
    globalThis.__okkhorMemoryEphemeralStore = createMemoryCounterStore();
  }

  return globalThis.__okkhorMemoryEphemeralStore;
}

async function getRedisClient() {
  const url = process.env.REDIS_URL;

  if (!url) {
    throw new Error("REDIS_URL is required when EPHEMERAL_STORAGE_DRIVER=redis.");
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
      console.error("[redis] Ephemeral store client error.", error);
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

const ATOMIC_INCR_EXPIRE_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return current
`;

function createRedisEphemeralStore(): EphemeralStore {
  return {
    async increment(key, windowSeconds) {
      const client = await getRedisClient();
      const count = await client.eval(ATOMIC_INCR_EXPIRE_LUA, {
        keys: [key],
        arguments: [String(windowSeconds)],
      });

      return Number(count);
    },
    async read(key) {
      const client = await getRedisClient();
      const value = await client.get(key);
      const count = Number(value);

      // `GET` on a missing key yields `null` -> `0`; a lapsed window has already been evicted by Redis.
      return Number.isFinite(count) ? count : 0;
    },
  };
}

let redisEphemeralStore: EphemeralStore | undefined;

function getRedisEphemeralStore(): EphemeralStore {
  if (!redisEphemeralStore) {
    redisEphemeralStore = createRedisEphemeralStore();
  }

  return redisEphemeralStore;
}

export function getEphemeralStore(): EphemeralStore {
  const driver = getDriver();

  if (driver === "memory") {
    return getMemoryEphemeralStore();
  }

  if (driver === "redis") {
    return getRedisEphemeralStore();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryEphemeralStore();
  }

  // Redis is optional by design: without REDIS_URL the application still runs, using memory.
  if (process.env.REDIS_URL) {
    return getRedisEphemeralStore();
  }

  return getMemoryEphemeralStore();
}

export function resetEphemeralStoreForTesting() {
  globalThis.__okkhorMemoryEphemeralStore = createMemoryCounterStore();
  redisEphemeralStore = undefined;
}
