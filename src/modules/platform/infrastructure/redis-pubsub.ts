import { createClient } from "redis";

/**
 * Cross-device sync rides on Redis pub/sub (§4.6, ADR-005). This is a transport port, not a store:
 * events are fire-and-forget and are never replayed, so a dropped subscriber re-fetches
 * authoritative state over HTTP instead of expecting the stream to be durable.
 */
export type StreamEvent = {
  type: string;
  payload: unknown;
  occurredAt: string;
};

export type EventPublisher = {
  publish(channel: string, event: StreamEvent): Promise<void>;
};

export type EventSubscriber = {
  /** Subscribes to `channel`; resolves with an idempotent unsubscribe function. */
  subscribe(channel: string, onEvent: (event: StreamEvent) => void): Promise<() => Promise<void>>;
};

type EventStreamDriver = "auto" | "memory" | "redis";

type Listener = (event: StreamEvent) => void;

declare global {
  var __okkhorMemoryEventBus: Map<string, Set<Listener>> | undefined;
  var __okkhorRedisPubClient: ReturnType<typeof createClient> | undefined;
  var __okkhorRedisConnectPromise: Promise<unknown> | undefined;
}

/** The per-user channel every cross-device event is published on. */
export function userChannel(userId: string): string {
  return `user:${userId}`;
}

function getDriver(): EventStreamDriver {
  const driver = process.env.EVENT_STREAM_DRIVER;

  if (driver === "memory" || driver === "redis") {
    return driver;
  }

  return "auto";
}

function getMemoryBus(): Map<string, Set<Listener>> {
  if (!globalThis.__okkhorMemoryEventBus) {
    globalThis.__okkhorMemoryEventBus = new Map();
  }

  return globalThis.__okkhorMemoryEventBus;
}

async function getRedisPublisherClient() {
  const url = process.env.REDIS_URL;

  if (!url) {
    throw new Error("REDIS_URL is required when EVENT_STREAM_DRIVER=redis.");
  }

  let client = globalThis.__okkhorRedisPubClient;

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
      console.error("[redis] Event stream client error.", error);
    });
    globalThis.__okkhorRedisPubClient = client;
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

function createMemoryPublisher(): EventPublisher {
  return {
    async publish(channel, event) {
      const listeners = getMemoryBus().get(channel);

      if (!listeners) {
        return;
      }

      for (const listener of [...listeners]) {
        listener(event);
      }
    },
  };
}

function createMemorySubscriber(): EventSubscriber {
  return {
    async subscribe(channel, onEvent) {
      const bus = getMemoryBus();
      const listeners = bus.get(channel) ?? new Set<Listener>();
      listeners.add(onEvent);
      bus.set(channel, listeners);

      return async () => {
        listeners.delete(onEvent);

        if (listeners.size === 0) {
          bus.delete(channel);
        }
      };
    },
  };
}

function createRedisPublisher(): EventPublisher {
  return {
    async publish(channel, event) {
      const client = await getRedisPublisherClient();
      await client.publish(channel, JSON.stringify(event));
    },
  };
}

function createRedisSubscriber(): EventSubscriber {
  return {
    async subscribe(channel, onEvent) {
      const client = await getRedisPublisherClient();
      // A subscribed node-redis connection cannot run other commands, so each subscription gets its
      // own dedicated connection.
      const subscriber = client.duplicate();

      subscriber.on("error", (error) => {
        console.error("[redis] Event stream subscriber error.", error);
      });
      await subscriber.connect();
      await subscriber.subscribe(channel, (message) => {
        try {
          onEvent(JSON.parse(message) as StreamEvent);
        } catch (error) {
          console.error("[redis] Dropped malformed stream event.", error);
        }
      });

      return async () => {
        await subscriber.unsubscribe(channel);

        if (subscriber.isOpen) {
          await subscriber.quit();
        }
      };
    },
  };
}

let memoryPublisher: EventPublisher | undefined;
let memorySubscriber: EventSubscriber | undefined;
let redisPublisher: EventPublisher | undefined;
let redisSubscriber: EventSubscriber | undefined;

function shouldUseRedis(): boolean {
  const driver = getDriver();

  if (driver === "memory") {
    return false;
  }

  if (driver === "redis") {
    return true;
  }

  if (process.env.NODE_ENV === "test") {
    return false;
  }

  // Redis is optional by design: without REDIS_URL the stream runs in-process only.
  return Boolean(process.env.REDIS_URL);
}

export function getEventPublisher(): EventPublisher {
  if (shouldUseRedis()) {
    redisPublisher ??= createRedisPublisher();

    return redisPublisher;
  }

  memoryPublisher ??= createMemoryPublisher();

  return memoryPublisher;
}

export function getEventSubscriber(): EventSubscriber {
  if (shouldUseRedis()) {
    redisSubscriber ??= createRedisSubscriber();

    return redisSubscriber;
  }

  memorySubscriber ??= createMemorySubscriber();

  return memorySubscriber;
}

export function resetEventStreamForTesting() {
  globalThis.__okkhorMemoryEventBus = new Map();
  memoryPublisher = undefined;
  memorySubscriber = undefined;
  redisPublisher = undefined;
  redisSubscriber = undefined;
}
