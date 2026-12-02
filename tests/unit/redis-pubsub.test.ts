import { createNotification } from "@/src/modules/notifications/application/notification-service";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getEventPublisher,
  getEventSubscriber,
  resetEventStreamForTesting,
  userChannel,
} from "@/src/modules/platform/infrastructure/redis-pubsub";
import { recordWatchProgress } from "@/src/modules/watch-progress/application/watch-progress-service";
import { resetWatchProgressStoreForTesting } from "@/src/modules/watch-progress/infrastructure/watch-progress-store";

/*
 * §4.6 — cross-device sync rides on Redis pub/sub, the in-stack answer that replaces the "Durable
 * Objects" line item (D5). The port this task adds must behave identically on the memory driver
 * (tests, Redis-less deploys) and the redis driver, so the SSE route and this test exercise one
 * contract.
 */
describe("event stream pub/sub", () => {
  const originalDriver = process.env.EVENT_STREAM_DRIVER;
  const originalRedisUrl = process.env.REDIS_URL;

  beforeEach(() => {
    resetEventStreamForTesting();
    resetNotificationStoreForTesting();
    resetWatchProgressStoreForTesting();
    delete process.env.EVENT_STREAM_DRIVER;
    delete process.env.REDIS_URL;
  });

  afterEach(() => {
    resetEventStreamForTesting();

    if (originalDriver === undefined) {
      delete process.env.EVENT_STREAM_DRIVER;
    } else {
      process.env.EVENT_STREAM_DRIVER = originalDriver;
    }

    if (originalRedisUrl === undefined) {
      delete process.env.REDIS_URL;
    } else {
      process.env.REDIS_URL = originalRedisUrl;
    }
  });

  it("namespaces every channel by user id", () => {
    expect(userChannel("user-1")).toBe("user:user-1");
  });

  it("delivers a published event to a subscriber on the same channel", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event);
    });

    await getEventPublisher().publish(userChannel("user-1"), {
      type: "watch-progress",
      payload: { episodeId: "ep-1", positionSeconds: 42 },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([
      {
        type: "watch-progress",
        payload: { episodeId: "ep-1", positionSeconds: 42 },
        occurredAt: "2026-12-02T00:00:00.000Z",
      },
    ]);

    await unsubscribe();
  });

  it("does not leak events across user channels", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event);
    });

    await getEventPublisher().publish(userChannel("user-2"), {
      type: "notification",
      payload: { id: "n-1" },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([]);

    await unsubscribe();
  });

  it("stops delivery once a subscriber unsubscribes", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event);
    });

    await unsubscribe();
    await getEventPublisher().publish(userChannel("user-1"), {
      type: "unread-count",
      payload: { unread: 3 },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([]);
  });

  it("publishes a watch-progress event when progress is saved", async () => {
    const received: string[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event.type);
    });

    await recordWatchProgress(
      { id: "user-1", roles: [] },
      { episodeId: "ep-1", positionSeconds: 30 },
    );

    expect(received).toEqual(["watch-progress"]);

    await unsubscribe();
  });

  it("publishes an unread-count event when a notification is created", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push({ type: event.type, payload: event.payload });
    });

    await createNotification({
      recipientId: "user-1",
      type: "announcement",
      title: "Welcome to the archive",
      body: "New research is live this week.",
      href: "/notifications",
      dedupeKey: "welcome:user-1",
    });

    expect(received).toEqual([{ type: "unread-count", payload: { unread: 1 } }]);

    await unsubscribe();
  });

  it("surfaces an error when the redis driver is forced without a connection url", async () => {
    process.env.EVENT_STREAM_DRIVER = "redis";

    await expect(
      getEventSubscriber().subscribe(userChannel("user-1"), () => {}),
    ).rejects.toThrow("REDIS_URL is required");
  });
});
