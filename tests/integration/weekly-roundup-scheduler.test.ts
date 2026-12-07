import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startRecurringJobs } from "@/app/scheduler/recurring-job-runner";
import { ONE_WEEK_MS, scheduledJobs } from "@/app/scheduler/scheduled-jobs";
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
    displayName: "Scheduled Member",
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

/** Seeds one in-week item, thread, reply, and session — one week of real activity for the digest. */
function seedWeek() {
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
  getCommunityStore().replies.set("reply-in", {
    id: "reply-in",
    threadId: "thread-in",
    authorId: "u-author",
    body: "Reply",
    createdAt: "2026-11-28T00:00:00.000Z",
    moderationState: "visible",
  });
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
}

describe("weekly-roundups schedule", () => {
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

  it("registers the weekly-roundups job on a one-week cadence", () => {
    const job = scheduledJobs.find((candidate) => candidate.name === "weekly-roundups");

    expect(job).toBeDefined();
    expect(job?.intervalMs).toBe(ONE_WEEK_MS);
    expect(job?.intervalMs).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("delivers one real digest per opted-in member through the runner's tick, and is idempotent", async () => {
    seedWeek();

    const optedIn = await member("01710000201", "scheduled@example.com");
    const optedOut = await member("01710000202");
    await getMemorySettingsRepository().upsertPreferences(preferences(optedIn));
    await getMemorySettingsRepository().upsertPreferences(
      preferences(optedOut, { weeklyRoundups: false }),
    );

    const runner = startRecurringJobs({ jobs: scheduledJobs, now: () => NOW });

    try {
      await runner.tick();

      // The runner reached the producer's hook: the job logged a structured run record.
      expect(console.info).toHaveBeenCalledWith(expect.stringContaining('"job":"weekly-roundups"'));

      const inbox = await inApp(optedIn);

      expect(inbox).toHaveLength(1);
      expect(inbox[0]).toMatchObject({
        recipientId: optedIn,
        type: "weekly_roundup",
        dedupeKey: `weekly_roundup:${WEEK_KEY}`,
      });
      expect(await inApp(optedOut)).toHaveLength(0);

      // The opted-in member's email was dispatched through the `log` channel.
      expect(getLastNotificationMessageForTesting()?.subject).toBe("Your weekly roundup");
      expect(getLastNotificationMessageForTesting()?.destination.email).toBe("scheduled@example.com");

      // A second tick in the same ISO week is a no-op for the row and the email.
      await runner.tick();

      expect(await inApp(optedIn)).toHaveLength(1);
    } finally {
      runner.stop();
    }
  });
});
