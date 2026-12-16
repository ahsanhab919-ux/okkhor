import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  countUnreadNotifications,
  createNotification,
  dismissNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/src/modules/notifications/application/notification-service";
import { NotificationError } from "@/src/modules/notifications/domain/notification-errors";
import { nextNotificationCursor } from "@/src/modules/notifications/domain/notification-pagination";
import {
  DEFAULT_NOTIFICATION_PAGE_SIZE,
  MAX_NOTIFICATION_PAGE_SIZE,
  listNotificationsSchema,
} from "@/src/modules/notifications/domain/notification-schemas";
import type {
  CreateNotificationInput,
  Notification,
  NotificationActor,
  NotificationType,
} from "@/src/modules/notifications/domain/notification-types";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import type { NotificationChannel } from "@/src/modules/platform/domain/notification-types";

const channelState = vi.hoisted(() => ({ channels: [] as NotificationChannel[] }));

vi.mock("@/src/modules/platform/infrastructure/notification-channel", () => ({
  getNotificationChannels: () => channelState.channels,
}));

const member: NotificationActor = { id: "u-member" };
const other: NotificationActor = { id: "u-other" };

function captureChannel() {
  const send = vi.fn().mockResolvedValue(undefined);

  return { channel: { kind: "log", send } as NotificationChannel, send };
}

function input(overrides: Partial<CreateNotificationInput> = {}): CreateNotificationInput {
  return {
    recipientId: member.id,
    type: "content_hidden",
    title: "Your reply was hidden",
    body: "An administrator hid your reply in a community discussion.",
    href: "/community/thread-1",
    dedupeKey: "content_hidden:reply-1",
    ...overrides,
  };
}

describe("notifications schemas", () => {
  it("clamps the inbox limit and never fails a parse", () => {
    expect(listNotificationsSchema.parse({}).limit).toBe(DEFAULT_NOTIFICATION_PAGE_SIZE);
    expect(listNotificationsSchema.parse({ limit: undefined }).limit).toBe(DEFAULT_NOTIFICATION_PAGE_SIZE);
    expect(listNotificationsSchema.parse({ limit: 5 }).limit).toBe(5);
    expect(listNotificationsSchema.parse({ limit: 0 }).limit).toBe(DEFAULT_NOTIFICATION_PAGE_SIZE);
    expect(listNotificationsSchema.parse({ limit: -3 }).limit).toBe(DEFAULT_NOTIFICATION_PAGE_SIZE);
    expect(listNotificationsSchema.parse({ limit: 999 }).limit).toBe(MAX_NOTIFICATION_PAGE_SIZE);
    expect(listNotificationsSchema.parse({ limit: "7.9" }).limit).toBe(7);
  });
});

describe("notification service", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    channelState.channels = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("persists and delivers a created notification", async () => {
    const { channel, send } = captureChannel();
    channelState.channels = [channel];

    const result = await createNotification(
      input({ destination: { phoneNumber: "+8801712345678", email: "member@example.com" } }),
    );

    expect(result.created).toBe(true);
    expect(result.notification).toMatchObject({
      recipientId: member.id,
      type: "content_hidden",
      dedupeKey: "content_hidden:reply-1",
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      destination: { phoneNumber: "+8801712345678", email: "member@example.com" },
      subject: "Your reply was hidden",
      body: "An administrator hid your reply in a community discussion.",
    });
    expect(await listNotifications(member)).toHaveLength(1);
  });

  it("is idempotent on (recipientId, dedupeKey) and never re-sends", async () => {
    const { channel, send } = captureChannel();
    channelState.channels = [channel];

    const first = await createNotification(input({ destination: { phoneNumber: "+8801" } }));
    const second = await createNotification(
      input({ title: "Different title", destination: { phoneNumber: "+8801" } }),
    );

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.notification.id).toBe(first.notification.id);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await listNotifications(member)).toHaveLength(1);
  });

  it("delivers only when a destination is resolved", async () => {
    const { channel, send } = captureChannel();
    channelState.channels = [channel];

    const result = await createNotification(input());

    expect(result.created).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it("logs and does not throw when no channel is configured", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    channelState.channels = [];

    const result = await createNotification(input({ destination: { phoneNumber: "+8801" } }));

    expect(result.created).toBe(true);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("swallows a channel failure so the row still stands", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    channelState.channels = [{ kind: "sms", send: vi.fn().mockRejectedValue(new Error("gateway down")) }];

    const result = await createNotification(input({ destination: { phoneNumber: "+8801" } }));

    expect(result.created).toBe(true);
    expect(await listNotifications(member)).toHaveLength(1);
  });

  it("stores and delivers a reply_posted notification, one row per recipient per reply", async () => {
    const { channel, send } = captureChannel();
    channelState.channels = [channel];

    const reply = input({
      type: "reply_posted",
      title: "New reply in a discussion you're part of",
      body: "Someone replied to a community thread you're part of. Open it to catch up.",
      href: "/community/thread-1",
      dedupeKey: "reply_posted:reply-9",
      destination: { phoneNumber: "+8801" },
    });

    const first = await createNotification(reply);
    const sameRecipientAgain = await createNotification(reply);
    const otherRecipient = await createNotification({ ...reply, recipientId: other.id });

    expect(first.created).toBe(true);
    expect(first.notification.type).toBe("reply_posted");
    expect(sameRecipientAgain.created).toBe(false);
    expect(otherRecipient.created).toBe(true);
    expect(await listNotifications(member)).toHaveLength(1);
    expect(await listNotifications(other)).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("keys a verification notification on the decision, so a re-decision notifies again", async () => {
    const { channel, send } = captureChannel();
    channelState.channels = [channel];

    const firstDecision = input({
      type: "verification_rejected",
      title: "Your scholar verification was rejected",
      body: "An administrator reviewed your scholar verification and did not approve it. You can update and resubmit your application.",
      href: "/scholar-verify",
      dedupeKey: "verification_rejected:app-1:2026-07-01T00:00:00.000Z",
      destination: { phoneNumber: "+8801" },
    });

    const first = await createNotification(firstDecision);
    const retried = await createNotification(firstDecision);
    // The same application decided again at a later time is a new decision → a new row.
    const reDecided = await createNotification({
      ...firstDecision,
      dedupeKey: "verification_rejected:app-1:2026-08-01T00:00:00.000Z",
    });

    expect(first.created).toBe(true);
    expect(first.notification.type).toBe("verification_rejected");
    expect(retried.created).toBe(false);
    expect(reDecided.created).toBe(true);
    expect(reDecided.notification.id).not.toBe(first.notification.id);
    expect(await listNotifications(member)).toHaveLength(2);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("lists only the member's notifications, newest first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      await createNotification(input({ dedupeKey: "a" }));
      vi.setSystemTime(new Date("2026-01-02T00:00:00.000Z"));
      await createNotification(input({ dedupeKey: "b" }));
      await createNotification(input({ recipientId: other.id, dedupeKey: "c" }));

      const list = await listNotifications(member);

      expect(list.map((notification) => notification.dedupeKey)).toEqual(["b", "a"]);
      expect(list.every((notification) => notification.recipientId === member.id)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks one read idempotently and rejects a foreign id", async () => {
    const { notification } = await createNotification(input());

    const read = await markNotificationRead(member, notification.id);

    expect(read.readAt).toBeTruthy();

    const again = await markNotificationRead(member, notification.id);

    expect(again.readAt).toBe(read.readAt);

    const foreign = await createNotification(input({ recipientId: other.id, dedupeKey: "other" }));

    await expect(markNotificationRead(member, foreign.notification.id)).rejects.toMatchObject({
      code: "NOTIFICATION_NOT_FOUND",
      status: 404,
    });
    await expect(markNotificationRead(member, "missing")).rejects.toBeInstanceOf(NotificationError);
  });

  it("marks all read and returns the count, then zero on a repeat", async () => {
    await createNotification(input({ dedupeKey: "a" }));
    await createNotification(input({ dedupeKey: "b" }));
    await createNotification(input({ recipientId: other.id, dedupeKey: "c" }));

    expect(await markAllNotificationsRead(member)).toBe(2);
    expect(await markAllNotificationsRead(member)).toBe(0);
    expect((await listNotifications(member)).every((notification) => notification.readAt)).toBe(true);
  });

  it("counts only the member's unread notifications", async () => {
    expect(await countUnreadNotifications(member)).toBe(0);

    const first = await createNotification(input({ dedupeKey: "a" }));
    await createNotification(input({ dedupeKey: "b" }));
    await createNotification(input({ recipientId: other.id, dedupeKey: "c" }));

    // Two unread for the member; the other member's row is never counted.
    expect(await countUnreadNotifications(member)).toBe(2);
    expect(await countUnreadNotifications(other)).toBe(1);

    await markNotificationRead(member, first.notification.id);

    expect(await countUnreadNotifications(member)).toBe(1);

    await markAllNotificationsRead(member);

    expect(await countUnreadNotifications(member)).toBe(0);
  });
});

describe("notifications memory repository", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
  });

  it("creates idempotently on (recipientId, dedupeKey)", async () => {
    const repository = getMemoryNotificationRepository();

    const first = await repository.createNotification({
      id: "n-1",
      recipientId: "u-1",
      type: "content_hidden",
      title: "First",
      body: "First body",
      href: "/community",
      dedupeKey: "same-key",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    const again = await repository.createNotification({
      id: "n-2",
      recipientId: "u-1",
      type: "content_hidden",
      title: "Second",
      body: "Second body",
      href: "/community",
      dedupeKey: "same-key",
      createdAt: "2026-02-01T00:00:00.000Z",
    });

    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.notification.id).toBe("n-1");
    expect(await repository.listNotifications("u-1", { limit: 10 })).toHaveLength(1);
  });

  it("counts unread rows for the recipient only", async () => {
    const repository = getMemoryNotificationRepository();

    await repository.createNotification({
      id: "n-1",
      recipientId: "u-1",
      type: "content_hidden",
      title: "First",
      body: "First body",
      href: "/community",
      dedupeKey: "a",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    await repository.createNotification({
      id: "n-2",
      recipientId: "u-2",
      type: "content_hidden",
      title: "Second",
      body: "Second body",
      href: "/community",
      dedupeKey: "b",
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    expect(await repository.countUnread("u-1")).toBe(1);
    expect(await repository.countUnread("u-2")).toBe(1);
    expect(await repository.countUnread("nobody")).toBe(0);
  });
});

/** A stored notification with an explicit id/instant, for the pagination and filter assertions. */
function storedNotification(input: {
  id: string;
  createdAt: string;
  type?: NotificationType;
  recipientId?: string;
  readAt?: string;
}): Notification {
  return {
    id: input.id,
    recipientId: input.recipientId ?? member.id,
    type: input.type ?? "content_hidden",
    title: "Title",
    body: "Body",
    href: "/community",
    dedupeKey: input.id,
    readAt: input.readAt,
    createdAt: input.createdAt,
  };
}

async function seed(rows: Notification[]) {
  const repository = getMemoryNotificationRepository();

  for (const row of rows) {
    await repository.createNotification(row);
  }
}

describe("notifications pagination", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("pages newest-first with a keyset cursor that resumes strictly after the last row", async () => {
    await seed([
      storedNotification({ id: "a", createdAt: "2026-01-03T00:00:00.000Z" }),
      storedNotification({ id: "b", createdAt: "2026-01-02T00:00:00.000Z" }),
      storedNotification({ id: "c", createdAt: "2026-01-01T00:00:00.000Z" }),
    ]);

    const firstPage = await listNotifications(member, { limit: 2 });

    expect(firstPage.map((notification) => notification.id)).toEqual(["a", "b"]);

    const cursor = nextNotificationCursor(firstPage, 2);

    expect(cursor).toEqual({ createdAt: "2026-01-02T00:00:00.000Z", id: "b" });

    if (!cursor) {
      throw new Error("expected a next-page cursor");
    }

    const secondPage = await listNotifications(member, {
      limit: 2,
      beforeCreatedAt: cursor.createdAt,
      beforeId: cursor.id,
    });

    // The cursor resumes strictly after `b`, so no row is repeated and none is skipped.
    expect(secondPage.map((notification) => notification.id)).toEqual(["c"]);
    // A short page has no next cursor, so the island hides "Load more".
    expect(nextNotificationCursor(secondPage, 2)).toBeNull();
  });

  it("breaks a createdAt tie on the id, so a page boundary never skips or repeats a row", async () => {
    await seed([
      storedNotification({ id: "id-c", createdAt: "2026-01-01T00:00:00.000Z" }),
      storedNotification({ id: "id-b", createdAt: "2026-01-01T00:00:00.000Z" }),
      storedNotification({ id: "id-a", createdAt: "2026-01-01T00:00:00.000Z" }),
    ]);

    const firstPage = await listNotifications(member, { limit: 2 });

    // Same instant → id descending (`id-c` then `id-b`).
    expect(firstPage.map((notification) => notification.id)).toEqual(["id-c", "id-b"]);

    const cursor = nextNotificationCursor(firstPage, 2);

    expect(cursor).toEqual({ createdAt: "2026-01-01T00:00:00.000Z", id: "id-b" });

    if (!cursor) {
      throw new Error("expected a next-page cursor");
    }

    const secondPage = await listNotifications(member, {
      limit: 2,
      beforeCreatedAt: cursor.createdAt,
      beforeId: cursor.id,
    });

    // The tie is broken on the id, so the third row is neither skipped nor repeated.
    expect(secondPage.map((notification) => notification.id)).toEqual(["id-a"]);
  });
});

describe("notifications filtering", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("narrows the page to one category server-side", async () => {
    await seed([
      storedNotification({ id: "n1", type: "content_approved", createdAt: "2026-01-03T00:00:00.000Z" }),
      storedNotification({ id: "n2", type: "reply_posted", createdAt: "2026-01-02T00:00:00.000Z" }),
      storedNotification({ id: "n3", type: "security_new_device", createdAt: "2026-01-01T00:00:00.000Z" }),
    ]);

    const community = await listNotifications(member, { category: "community" });

    expect(community.map((notification) => notification.id)).toEqual(["n2"]);

    const security = await listNotifications(member, { category: "security" });

    expect(security.map((notification) => notification.id)).toEqual(["n3"]);
  });

  it("narrows the page to unread rows server-side", async () => {
    await seed([
      storedNotification({
        id: "read",
        createdAt: "2026-01-03T00:00:00.000Z",
        readAt: "2026-01-04T00:00:00.000Z",
      }),
      storedNotification({ id: "unread-a", createdAt: "2026-01-02T00:00:00.000Z" }),
      storedNotification({ id: "unread-b", createdAt: "2026-01-01T00:00:00.000Z" }),
    ]);

    const unread = await listNotifications(member, { unread: true });

    expect(unread.map((notification) => notification.id)).toEqual(["unread-a", "unread-b"]);

    // `unread: false` (like an absent filter) returns every row.
    const all = await listNotifications(member, { unread: false });

    expect(all.map((notification) => notification.id)).toEqual(["read", "unread-a", "unread-b"]);
  });
});

describe("notification dismiss", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("hard-deletes one of the member's notifications", async () => {
    await seed([
      storedNotification({ id: "keep", createdAt: "2026-01-02T00:00:00.000Z" }),
      storedNotification({ id: "drop", createdAt: "2026-01-01T00:00:00.000Z" }),
    ]);

    expect(await dismissNotification(member, "drop")).toBe(true);
    expect((await listNotifications(member)).map((notification) => notification.id)).toEqual(["keep"]);
  });

  it("refuses a foreign or unknown id with the same 404, leaving the row untouched", async () => {
    await seed([
      storedNotification({ id: "own", createdAt: "2026-01-02T00:00:00.000Z" }),
      storedNotification({
        id: "foreign",
        recipientId: other.id,
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
    ]);

    await expect(dismissNotification(member, "foreign")).rejects.toMatchObject({
      code: "NOTIFICATION_NOT_FOUND",
      status: 404,
    });
    await expect(dismissNotification(member, "missing")).rejects.toBeInstanceOf(NotificationError);
    // The refused dismiss left the other member's row in place.
    expect(await listNotifications(other)).toHaveLength(1);
  });
});
