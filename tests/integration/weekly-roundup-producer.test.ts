import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deliverWeeklyRoundups } from "@/app/api/notifications/roundup-producers";
import {
  getCommunityStore,
  resetCommunityStoreForTesting,
} from "@/src/modules/community/infrastructure/community-store";
import {
  getContentStore,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import type { Notification } from "@/src/modules/notifications/domain/notification-types";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import {
  getSessionStore,
  resetSessionStoreForTesting,
} from "@/src/modules/sessions/infrastructure/session-store";
import type { MemberPreferences } from "@/src/modules/settings/domain/settings-types";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

/** Sunday 2026-11-29, the last day of ISO week `2026-W48`. */
const NOW = new Date("2026-11-29T12:00:00.000Z");
const WEEK_KEY = "2026-W48";

function preferences(userId: string, overrides: Partial<MemberPreferences> = {}): MemberPreferences {
  return {
    userId,
    theme: "dark",
    fontScale: 16,
    emailDispatch: true,
    systemPush: true,
    weeklyRoundups: true,
    screenReaderOptimized: false,
    notifySecurity: true,
    notifyMembership: true,
    notifyContent: true,
    notifyCommunity: true,
    notifySessions: true,
    brandSound: true,
    updatedAt: "2026-11-29T00:00:00.000Z",
    ...overrides,
  };
}

/** Registers a member and returns their id. */
async function member(phoneNumber: string, email?: string): Promise<string> {
  const result = await provisionUser({
    phoneNumber,
    displayName: "Weekly Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
    email: email ?? `${phoneNumber}@example.com`,
  });

  return result.user.id;
}

async function inApp(userId: string): Promise<Notification[]> {
  return getMemoryNotificationRepository().listNotifications(userId, { limit: 20 });
}

/** Seeds one in-week published research item plus one out-of-week item the digest must ignore. */
function seedContent() {
  getContentStore().items.set("item-in", {
    id: "item-in",
    title: "In-week research",
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: ["history"],
    status: "published",
    publishedAt: "2026-11-24T09:00:00.000Z",
    authorId: "u-author",
    createdAt: "2026-11-24T09:00:00.000Z",
    updatedAt: "2026-11-24T09:00:00.000Z",
  });
  getContentStore().items.set("item-out", {
    id: "item-out",
    title: "Out-of-week research",
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: ["history"],
    status: "published",
    publishedAt: "2026-11-30T09:00:00.000Z",
    authorId: "u-author",
    createdAt: "2026-11-30T09:00:00.000Z",
    updatedAt: "2026-11-30T09:00:00.000Z",
  });
}

/** Seeds one in-week thread and reply plus an out-of-week thread the digest must ignore. */
function seedCommunity() {
  getCommunityStore().threads.set("thread-in", {
    id: "thread-in",
    authorId: "u-author",
    title: "In-week thread",
    body: "Body",
    category: "general",
    createdAt: "2026-11-23T00:00:00.000Z",
    updatedAt: "2026-11-23T00:00:00.000Z",
    moderationState: "visible",
    locked: false,
  });
  getCommunityStore().threads.set("thread-out", {
    id: "thread-out",
    authorId: "u-author",
    title: "Out-of-week thread",
    body: "Body",
    category: "general",
    createdAt: "2026-11-22T00:00:00.000Z",
    updatedAt: "2026-11-22T00:00:00.000Z",
    moderationState: "visible",
    locked: false,
  });
  getCommunityStore().replies.set("reply-in", {
    id: "reply-in",
    threadId: "thread-in",
    authorId: "u-author",
    body: "Reply",
    createdAt: "2026-11-28T00:00:00.000Z",
    moderationState: "visible",
  });
}

/** Seeds one in-week scheduled session, one in-week cancelled session, and one out-of-week session. */
function seedSessions() {
  getSessionStore().sessions.set("session-in", {
    id: "session-in",
    hostId: "u-host",
    researchItemId: "item-in",
    title: "In-week session",
    description: "Description",
    scheduledAt: "2026-11-25T00:00:00.000Z",
    durationMinutes: 60,
    location: "Online",
    status: "scheduled",
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  });
  getSessionStore().sessions.set("session-cancelled", {
    id: "session-cancelled",
    hostId: "u-host",
    researchItemId: "item-in",
    title: "Cancelled session",
    description: "Description",
    scheduledAt: "2026-11-26T00:00:00.000Z",
    durationMinutes: 60,
    location: "Online",
    status: "cancelled",
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  });
  getSessionStore().sessions.set("session-out", {
    id: "session-out",
    hostId: "u-host",
    researchItemId: "item-in",
    title: "Out-of-week session",
    description: "Description",
    scheduledAt: "2026-12-01T00:00:00.000Z",
    durationMinutes: 60,
    location: "Online",
    status: "scheduled",
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  });
}

describe("weekly roundup producer", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
    resetContentStoreForTesting();
    resetSessionStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    resetLogNotificationChannelForTesting();
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "log");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("delivers one real digest per opted-in member and none for an opted-out member", async () => {
    seedContent();
    seedCommunity();
    seedSessions();

    const optedIn = await member("01710000101", "opted-in@example.com");
    const optedOut = await member("01710000102");
    await getMemorySettingsRepository().upsertPreferences(preferences(optedIn));
    await getMemorySettingsRepository().upsertPreferences(preferences(optedOut, { weeklyRoundups: false }));

    const result = await deliverWeeklyRoundups(NOW);

    expect(result).toEqual({ attempted: 1, created: 1 });

    const inbox = await inApp(optedIn);

    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      recipientId: optedIn,
      type: "weekly_roundup",
      title: "Your weekly roundup",
      href: "/archive",
      dedupeKey: `weekly_roundup:${WEEK_KEY}`,
    });
    // The body carries the counts the week's real activity produces (1 item, 1 thread + 1 reply, 1 session).
    expect(inbox[0].body).toBe("1 new item, 2 community posts, and 1 session this week.");
    expect(await inApp(optedOut)).toHaveLength(0);

    // Only the opted-in member's email was dispatched, through the `log` channel.
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(getLastNotificationMessageForTesting()?.subject).toBe("Your weekly roundup");
    expect(getLastNotificationMessageForTesting()?.destination.email).toBe("opted-in@example.com");
  });

  it("is idempotent: a second run in the same week is a no-op for both the row and the email", async () => {
    seedContent();
    seedCommunity();
    seedSessions();

    const optedIn = await member("01710000111", "again@example.com");
    await getMemorySettingsRepository().upsertPreferences(preferences(optedIn));

    const first = await deliverWeeklyRoundups(NOW);
    const second = await deliverWeeklyRoundups(NOW);

    expect(first.created).toBe(1);
    expect(second.created).toBe(0);
    expect(await inApp(optedIn)).toHaveLength(1);
    // One row (deduped) and exactly one delivery across both runs.
    expect(console.info).toHaveBeenCalledTimes(1);
  });

  it("stores an in-app row for a muted member but never delivers their email", async () => {
    seedContent();
    seedCommunity();
    seedSessions();

    const muted = await member("01710000121", "muted@example.com");
    await getMemorySettingsRepository().upsertPreferences(preferences(muted, { emailDispatch: false }));

    const result = await deliverWeeklyRoundups(NOW);

    expect(result).toEqual({ attempted: 1, created: 1 });

    const inbox = await inApp(muted);

    expect(inbox).toHaveLength(1);
    expect(inbox[0].type).toBe("weekly_roundup");
    // The row is stored but no channel delivered anything.
    expect(console.info).not.toHaveBeenCalled();
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });
});
