import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deliverWeeklyRoundups } from "@/app/api/notifications/roundup-producers";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  composeWeeklyDigest,
  createWeeklyDigestNotification,
} from "@/src/modules/notifications/application/notification-service";
import type { WeeklyDigestActivity } from "@/src/modules/notifications/domain/notification-types";
import { isoWeekKey } from "@/src/modules/notifications/domain/notification-weeks";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import { listWeeklyRoundupRecipients } from "@/src/modules/settings/application/settings-service";
import type { MemberPreferences } from "@/src/modules/settings/domain/settings-types";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

/** Sunday 2026-11-29, the last day of ISO week `2026-W48`. */
const NOW = new Date("2026-11-29T12:00:00.000Z");
/** Sunday 2026-12-06, the last day of the following ISO week `2026-W49`. */
const NEXT_WEEK = new Date("2026-12-06T12:00:00.000Z");

function activity(overrides: Partial<WeeklyDigestActivity> = {}): WeeklyDigestActivity {
  return {
    publishedItems: [],
    threads: [],
    replies: [],
    sessions: [],
    ...overrides,
  };
}

function preferences(userId: string, overrides: Partial<MemberPreferences> = {}): MemberPreferences {
  return {
    userId,
    theme: "dark",
    fontScale: 16,
    emailDispatch: true,
    systemPush: true,
    weeklyRoundups: false,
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

async function inApp(userId: string) {
  return getMemoryNotificationRepository().listNotifications(userId, { limit: 20 });
}

describe("isoWeekKey", () => {
  it("names the ISO week with the zero-padded week number", () => {
    expect(isoWeekKey(new Date("2026-01-01T00:00:00.000Z"))).toBe("2026-W01");
    expect(isoWeekKey(new Date("2026-01-05T00:00:00.000Z"))).toBe("2026-W02");
    expect(isoWeekKey(new Date("2026-11-29T00:00:00.000Z"))).toBe("2026-W48");
  });

  it("uses the ISO week-year across the January boundary", () => {
    // Week 1 is the week containing the first Thursday, so Monday 2025-12-29 belongs to 2026-W01.
    expect(isoWeekKey(new Date("2025-12-29T00:00:00.000Z"))).toBe("2026-W01");
    expect(isoWeekKey(new Date("2026-01-04T23:59:59.000Z"))).toBe("2026-W01");
    // The day before that Monday is still the previous year's final week.
    expect(isoWeekKey(new Date("2025-12-28T00:00:00.000Z"))).toBe("2025-W52");
  });

  it("collapses every day of one ISO week to the same key, and Monday starts the next", () => {
    const monday = isoWeekKey(new Date("2026-11-23T00:00:00.000Z"));

    for (const day of ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]) {
      expect(isoWeekKey(new Date(`${day}T23:00:00.000Z`))).toBe(monday);
    }

    expect(isoWeekKey(new Date("2026-11-30T00:00:00.000Z"))).not.toBe(monday);
  });
});

describe("composeWeeklyDigest", () => {
  const mixedWeek = activity({
    publishedItems: [
      { id: "p1", title: "In", publishedAt: "2026-11-24T09:00:00.000Z" },
      { id: "p2", title: "Out", publishedAt: "2026-11-30T09:00:00.000Z" },
    ],
    threads: [
      { id: "t1", title: "In", createdAt: "2026-11-23T00:00:00.000Z" },
      { id: "t2", title: "Out", createdAt: "2026-11-22T00:00:00.000Z" },
    ],
    replies: [
      { id: "r1", threadId: "t1", createdAt: "2026-11-28T00:00:00.000Z" },
      { id: "r2", threadId: "t1", createdAt: "2026-11-30T00:00:00.000Z" },
    ],
    sessions: [
      { id: "s1", title: "In", scheduledAt: "2026-11-25T00:00:00.000Z", status: "scheduled" },
      { id: "s2", title: "Cancelled", scheduledAt: "2026-11-26T00:00:00.000Z", status: "cancelled" },
      { id: "s3", title: "Out", scheduledAt: "2026-12-01T00:00:00.000Z", status: "scheduled" },
    ],
  });

  it("builds exactly three sections with real in-week counts and working links", () => {
    const digest = composeWeeklyDigest({ userId: "u1", now: NOW, activity: mixedWeek });

    expect(digest.weekKey).toBe("2026-W48");
    expect(digest.title).toBe("Your weekly roundup");
    expect(digest.sections).toEqual([
      { heading: "Newly published research", count: 1, href: "/archive" },
      { heading: "Community activity", count: 2, href: "/community" },
      { heading: "Journal club sessions", count: 1, href: "/sessions" },
    ]);
    expect(digest.href).toBe("/archive");
    expect(digest.body).toBe("1 new item, 2 community posts, and 1 session this week.");
  });

  it("excludes activity outside the week and skips a missing or unparseable instant", () => {
    const digest = composeWeeklyDigest({
      userId: "u1",
      now: NOW,
      activity: activity({
        publishedItems: [
          { id: "p1", title: "No instant" },
          { id: "p2", title: "Bad instant", publishedAt: "not-a-date" },
          { id: "p3", title: "Out", publishedAt: "2026-11-30T00:00:00.000Z" },
        ],
      }),
    });

    expect(digest.sections.map((section) => section.count)).toEqual([0, 0, 0]);
    expect(digest.href).toBe("/notifications");
    expect(digest.body).toBe("A quiet week in the archive.");
  });

  it("never throws on an empty week and produces a valid quiet digest", () => {
    const digest = composeWeeklyDigest({ userId: "u1", now: NOW, activity: activity() });

    expect(digest.sections.map((section) => section.count)).toEqual([0, 0, 0]);
    expect(digest.href).toBe("/notifications");
    expect(digest.body).toBe("A quiet week in the archive.");
  });

  it("is pure — the same input yields the same digest and the input is not mutated", () => {
    const input = { userId: "u1", now: NOW, activity: mixedWeek };

    expect(composeWeeklyDigest(input)).toEqual(composeWeeklyDigest(input));
    expect(mixedWeek.publishedItems).toHaveLength(2);
    expect(mixedWeek.threads).toHaveLength(2);
    expect(mixedWeek.replies).toHaveLength(2);
    expect(mixedWeek.sessions).toHaveLength(3);
  });
});

describe("createWeeklyDigestNotification", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    resetLogNotificationChannelForTesting();
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "log");
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function digestFor(now: Date) {
    return composeWeeklyDigest({
      userId: "u1",
      now,
      activity: activity({
        publishedItems: [{ id: "p1", title: "A", publishedAt: now.toISOString() }],
      }),
    });
  }

  it("persists one row and delivers one email per week, idempotent within the week", async () => {
    const destination = { phoneNumber: "+8801700000001", email: "a@example.com" };
    const digest = digestFor(NOW);

    const first = await createWeeklyDigestNotification({ recipientId: "u1", digest, destination });
    const second = await createWeeklyDigestNotification({ recipientId: "u1", digest, destination });

    expect(first.created).toBe(true);
    expect(first.notification).toMatchObject({
      recipientId: "u1",
      type: "weekly_roundup",
      title: "Your weekly roundup",
      dedupeKey: "weekly_roundup:2026-W48",
    });
    expect(second.created).toBe(false);
    expect(second.notification.id).toBe(first.notification.id);
    expect(await inApp("u1")).toHaveLength(1);
    // The log channel observes delivery through `console.info`, recorded once for the week.
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(getLastNotificationMessageForTesting()?.subject).toBe("Your weekly roundup");
  });

  it("creates a distinct row and a second delivery for the next ISO week", async () => {
    const destination = { phoneNumber: "+8801700000001" };

    await createWeeklyDigestNotification({ recipientId: "u1", digest: digestFor(NOW), destination });
    const nextWeek = await createWeeklyDigestNotification({
      recipientId: "u1",
      digest: digestFor(NEXT_WEEK),
      destination,
    });

    expect(nextWeek.created).toBe(true);
    expect(nextWeek.notification.dedupeKey).toBe("weekly_roundup:2026-W49");
    expect(await inApp("u1")).toHaveLength(2);
    expect(console.info).toHaveBeenCalledTimes(2);
  });

  it("stores the in-app row but skips delivery when no destination is resolved", async () => {
    const result = await createWeeklyDigestNotification({ recipientId: "u1", digest: digestFor(NOW) });

    expect(result.created).toBe(true);
    expect(result.notification.type).toBe("weekly_roundup");
    expect(await inApp("u1")).toHaveLength(1);
    expect(console.info).not.toHaveBeenCalled();
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });
});

describe("listWeeklyRoundupRecipients", () => {
  beforeEach(() => {
    resetSettingsStoreForTesting();
  });

  it("returns only opted-in members, each with their emailDispatch", async () => {
    const repository = getMemorySettingsRepository();

    await repository.upsertPreferences(preferences("u-in-email", { weeklyRoundups: true, emailDispatch: true }));
    await repository.upsertPreferences(preferences("u-opt-out", { weeklyRoundups: false }));
    await repository.upsertPreferences(preferences("u-in-app", { weeklyRoundups: true, emailDispatch: false }));

    const recipients = await listWeeklyRoundupRecipients();

    expect(recipients).toHaveLength(2);
    expect(recipients).toEqual(
      expect.arrayContaining([
        { userId: "u-in-email", emailDispatch: true },
        { userId: "u-in-app", emailDispatch: false },
      ]),
    );
  });
});

describe("deliverWeeklyRoundups", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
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

  async function optIn(userId: string, emailDispatch: boolean) {
    await getMemorySettingsRepository().upsertPreferences(
      preferences(userId, { weeklyRoundups: true, emailDispatch }),
    );
  }

  it("creates a digest only for opted-in members", async () => {
    const optedIn = await member("01710000001");
    const optedOut = await member("01710000002");
    await optIn(optedIn, false);
    await getMemorySettingsRepository().upsertPreferences(preferences(optedOut, { weeklyRoundups: false }));

    const result = await deliverWeeklyRoundups(NOW);

    expect(result).toEqual({ attempted: 1, created: 1 });
    expect(await inApp(optedIn)).toHaveLength(1);
    expect(await inApp(optedOut)).toHaveLength(0);
  });

  it("is idempotent within a week and produces a distinct row for the next week", async () => {
    const userId = await member("01710000003");
    await optIn(userId, false);

    const first = await deliverWeeklyRoundups(NOW);
    const second = await deliverWeeklyRoundups(NOW);
    const nextWeek = await deliverWeeklyRoundups(NEXT_WEEK);

    expect(first.created).toBe(1);
    expect(second.created).toBe(0);
    expect(nextWeek.created).toBe(1);
    expect(await inApp(userId)).toHaveLength(2);
  });

  it("stores the row for a muted member but delivers only when emailDispatch is on", async () => {
    const muted = await member("01710000004");
    const emailing = await member("01710000005", "emailing@example.com");
    await optIn(muted, false);
    await optIn(emailing, true);

    const result = await deliverWeeklyRoundups(NOW);

    expect(result.attempted).toBe(2);
    expect(await inApp(muted)).toHaveLength(1);
    expect(await inApp(emailing)).toHaveLength(1);
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(getLastNotificationMessageForTesting()?.destination.email).toBe("emailing@example.com");
  });

  it("swallows one member's failure without stopping the others", async () => {
    const ok = await member("01710000006");
    const bad = await member("01710000007");
    await optIn(ok, false);
    await optIn(bad, false);

    const repository = getMemoryNotificationRepository();
    const original = repository.createNotification.bind(repository);

    vi.spyOn(repository, "createNotification").mockImplementation(async (notification) => {
      if (notification.recipientId === bad) {
        throw new Error("store down");
      }

      return original(notification);
    });

    const result = await deliverWeeklyRoundups(NOW);

    expect(result.attempted).toBe(2);
    expect(result.created).toBe(1);
    expect(await inApp(ok)).toHaveLength(1);
    expect(await inApp(bad)).toHaveLength(0);
    expect(console.error).toHaveBeenCalled();
  });
});
