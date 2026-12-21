import { createClient } from "redis";

export type RedisClient = ReturnType<typeof createClient>;

type RedisClientSlot = "__okkhorRedisClient" | "__okkhorRedisPubClient";
type RedisConnectPromiseSlot = "__okkhorRedisConnectPromise" | "__okkhorRedisPubConnectPromise";

declare global {
  var __okkhorRedisClient: RedisClient | undefined;
  var __okkhorRedisConnectPromise: Promise<unknown> | undefined;
  var __okkhorRedisPubClient: RedisClient | undefined;
  var __okkhorRedisPubConnectPromise: Promise<unknown> | undefined;
}

const DEFAULT_CONNECT_TIMEOUT_MS = 2000;

function waitForRedisReady(client: RedisClient, timeoutMs: number): Promise<void> {
  if (client.isReady) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const detach = (event: string, listener: (...args: unknown[]) => void) => {
      const emitter = client as unknown as {
        off?: (ev: string, fn: (...args: unknown[]) => void) => void;
        removeListener?: (ev: string, fn: (...args: unknown[]) => void) => void;
      };
      if (typeof emitter.off === "function") {
        emitter.off(event, listener);
      } else if (typeof emitter.removeListener === "function") {
        emitter.removeListener(event, listener);
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      detach("ready", onReady);
      detach("end", onEnd);
      detach("error", onError);
    };

    const onReady = () => {
      cleanup();
      resolve();
    };

    const onEnd = () => {
      cleanup();
      reject(new Error("Redis client connection ended before becoming ready."));
    };

    const onError = (error: unknown) => {
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Redis client did not become ready in time."));
    }, timeoutMs);

    client.once("ready", onReady);
    client.once("end", onEnd);
    client.once("error", onError);
  });
}

/**
 * Returns a connected and ready Redis client, deduplicating concurrent `connect()` calls and
 * waiting for the `ready` handshake when `isOpen` is already true (since `node-redis` sets
 * `isOpen = true` synchronously inside `connect()` before the socket handshake finishes).
 */
export async function getReadyRedisClient(options: {
  missingUrlMessage: string;
  clientSlot: RedisClientSlot;
  connectPromiseSlot: RedisConnectPromiseSlot;
  errorLogPrefix: string;
  connectTimeoutMs?: number;
}): Promise<RedisClient> {
  const url = process.env.REDIS_URL;

  if (!url) {
    throw new Error(options.missingUrlMessage);
  }

  const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  let client = globalThis[options.clientSlot];

  if (!client) {
    client = createClient({
      url,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: connectTimeoutMs,
        reconnectStrategy: (retries) => Math.min(retries * 100, 2000),
      },
    });
    client.on("error", (error) => {
      console.error(options.errorLogPrefix, error);
    });
    globalThis[options.clientSlot] = client;
  }

  const inFlightConnect = globalThis[options.connectPromiseSlot];

  if (inFlightConnect) {
    await inFlightConnect;
  } else if (!client.isOpen) {
    const connectPromise = client.connect().finally(() => {
      globalThis[options.connectPromiseSlot] = undefined;
    });
    globalThis[options.connectPromiseSlot] = connectPromise;
    await connectPromise;
  }

  if (!client.isReady) {
    await waitForRedisReady(client, connectTimeoutMs);
  }

  return client;
}
