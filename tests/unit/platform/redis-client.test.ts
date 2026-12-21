// @vitest-environment node
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeRedisClient extends EventEmitter {
  isOpen = false;
  isReady = false;
  connectImpl: () => Promise<void> = async () => {
    this.isReady = true;
    this.emit("ready");
  };

  connect = vi.fn(() => {
    // node-redis sets `isOpen = true` synchronously before the socket handshake finishes.
    this.isOpen = true;
    return this.connectImpl();
  });
}

let activeFakeClient: FakeRedisClient;

vi.mock("redis", () => ({
  createClient: vi.fn(() => activeFakeClient),
}));

import { getReadyRedisClient } from "@/src/modules/platform/infrastructure/redis-client";

describe("getReadyRedisClient", () => {
  const originalRedisUrl = process.env.REDIS_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    activeFakeClient = new FakeRedisClient();
    process.env.REDIS_URL = "redis://localhost:6380";
    globalThis.__okkhorRedisClient = undefined;
    globalThis.__okkhorRedisConnectPromise = undefined;
    globalThis.__okkhorRedisPubClient = undefined;
    globalThis.__okkhorRedisPubConnectPromise = undefined;
  });

  afterEach(() => {
    globalThis.__okkhorRedisClient = undefined;
    globalThis.__okkhorRedisConnectPromise = undefined;
    globalThis.__okkhorRedisPubClient = undefined;
    globalThis.__okkhorRedisPubConnectPromise = undefined;

    if (originalRedisUrl === undefined) {
      delete process.env.REDIS_URL;
    } else {
      process.env.REDIS_URL = originalRedisUrl;
    }
  });

  it("deduplicates concurrent connect() calls even though isOpen becomes true synchronously", async () => {
    let resolveConnect!: () => void;
    activeFakeClient.connectImpl = () =>
      new Promise<void>((resolve) => {
        resolveConnect = () => {
          activeFakeClient.isReady = true;
          activeFakeClient.emit("ready");
          resolve();
        };
      });

    const p1 = getReadyRedisClient({
      missingUrlMessage: "REDIS_URL missing",
      clientSlot: "__okkhorRedisClient",
      connectPromiseSlot: "__okkhorRedisConnectPromise",
      errorLogPrefix: "[redis] test",
    });
    const p2 = getReadyRedisClient({
      missingUrlMessage: "REDIS_URL missing",
      clientSlot: "__okkhorRedisClient",
      connectPromiseSlot: "__okkhorRedisConnectPromise",
      errorLogPrefix: "[redis] test",
    });

    // isOpen is already true, but neither caller should resolve before handshake completes.
    expect(activeFakeClient.isOpen).toBe(true);
    expect(activeFakeClient.isReady).toBe(false);
    expect(activeFakeClient.connect).toHaveBeenCalledTimes(1);

    let p2ResolvedEarly = false;
    void p2.then(() => {
      p2ResolvedEarly = true;
    });
    await Promise.resolve();
    expect(p2ResolvedEarly).toBe(false);

    resolveConnect();
    const [c1, c2] = await Promise.all([p1, p2]);
    expect(c1).toBe(activeFakeClient);
    expect(c2).toBe(activeFakeClient);
    expect(c1.isReady).toBe(true);
  });

  it("waits for the ready event when isOpen is true but isReady is false (reconnecting)", async () => {
    activeFakeClient.isOpen = true;
    activeFakeClient.isReady = false;
    globalThis.__okkhorRedisClient = activeFakeClient as unknown as NonNullable<
      typeof globalThis.__okkhorRedisClient
    >;

    let resolved = false;
    const clientPromise = getReadyRedisClient({
      missingUrlMessage: "REDIS_URL missing",
      clientSlot: "__okkhorRedisClient",
      connectPromiseSlot: "__okkhorRedisConnectPromise",
      errorLogPrefix: "[redis] test",
      connectTimeoutMs: 500,
    }).then((client) => {
      resolved = true;
      return client;
    });

    await Promise.resolve();
    expect(resolved).toBe(false);

    activeFakeClient.isReady = true;
    activeFakeClient.emit("ready");

    const client = await clientPromise;
    expect(client).toBe(activeFakeClient);
    expect(activeFakeClient.connect).not.toHaveBeenCalled();
  });

  it("rejects when the client stays unready past connectTimeoutMs", async () => {
    activeFakeClient.isOpen = true;
    activeFakeClient.isReady = false;
    globalThis.__okkhorRedisClient = activeFakeClient as unknown as NonNullable<
      typeof globalThis.__okkhorRedisClient
    >;

    await expect(
      getReadyRedisClient({
        missingUrlMessage: "REDIS_URL missing",
        clientSlot: "__okkhorRedisClient",
        connectPromiseSlot: "__okkhorRedisConnectPromise",
        errorLogPrefix: "[redis] test",
        connectTimeoutMs: 25,
      }),
    ).rejects.toThrow("Redis client did not become ready in time.");
  });
});
