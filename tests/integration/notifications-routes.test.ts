import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as resolveReportRoute } from "@/app/api/community/moderation/reports/[id]/route";
import { POST as moderateReplyRoute } from "@/app/api/community/moderation/replies/[id]/route";
import { POST as moderateThreadRoute } from "@/app/api/community/moderation/threads/[id]/route";
import { POST as reportsRoute } from "@/app/api/community/reports/route";
import { POST as createReplyRoute } from "@/app/api/community/threads/[id]/replies/route";
import { POST as createThreadRoute } from "@/app/api/community/threads/route";
import { DELETE as deleteNotificationRoute } from "@/app/api/notifications/[id]/route";
import { POST as markReadRoute } from "@/app/api/notifications/[id]/read/route";
import { GET as listNotificationsRoute } from "@/app/api/notifications/route";
import { POST as markAllReadRoute } from "@/app/api/notifications/read-all/route";
import { GET as unreadCountRoute } from "@/app/api/notifications/unread-count/route";
import { PATCH as saveMyApplicationRoute, POST as createMyApplicationRoute } from "@/app/api/verification/application/route";
import { PATCH as decideApplicationRoute } from "@/app/api/verification/applications/[id]/route";
import { resetCommunityStoreForTesting } from "@/src/modules/community/infrastructure/community-store";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type { Notification, NotificationType } from "@/src/modules/notifications/domain/notification-types";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getLastNotificationMessageForTesting,
  getLogNotificationChannel,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";
import { resetVerificationStoreForTesting } from "@/src/modules/verification/infrastructure/verification-store";

const THREADS_URL = "http://localhost/api/community/threads";
const REPORTS_URL = "http://localhost/api/community/reports";
const NOTIFICATIONS_URL = "http://localhost/api/notifications";
const APPLICATION_URL = "http://localhost/api/verification/application";
const APPLICATIONS_URL = "http://localhost/api/verification/applications";

type ErrorPayload = {
  error: { code: string };
};

type NotificationListPayload = {
  notifications: Notification[];
  nextCursor: { createdAt: string; id: string } | null;
};

function inboxUrl(query: string) {
  return query ? `${NOTIFICATIONS_URL}?${query}` : NOTIFICATIONS_URL;
}

function jsonRequest(method: string, body?: unknown, token?: string, url: string = NOTIFICATIONS_URL) {
  const request = new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

function idContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function persona(phoneNumber: string, roles: UserRole[] = ["learner"]) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Community Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function adminPersona(
  phoneNumber: string,
  scopes: string[] = ["moderation", "scholar-review"],
) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Staff Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  for (const scope of scopes) {
    await getStaffScopeRepository().grantScope({
      userId: grant.user.id,
      scope: scope as never,
      grantedBy: grant.user.id,
    });
  }

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return { token: refreshed.tokens.accessToken, userId: grant.user.id };
}

/** Saves a member's notification preferences in the settings module's store. */
async function setPreferencesFor(
  userId: string,
  overrides: { emailDispatch?: boolean; systemPush?: boolean } = {},
) {
  await getMemorySettingsRepository().upsertPreferences({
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
  });
}

async function createThreadFor(token: string, title = "A thread") {
  const response = await createThreadRoute(jsonRequest("POST", { title, body: "Body" }, token, THREADS_URL));

  return ((await response.json()) as { thread: { id: string } }).thread.id;
}

async function createReplyFor(token: string, threadId: string) {
  const response = await createReplyRoute(
    jsonRequest("POST", { body: "a reply" }, token, THREADS_URL),
    idContext(threadId),
  );

  return ((await response.json()) as { reply: { id: string } }).reply.id;
}

async function listInbox(token: string, query = "") {
  const response = await listNotificationsRoute(jsonRequest("GET", undefined, token, inboxUrl(query)));
  const payload = (await response.json()) as NotificationListPayload;

  return {
    status: response.status,
    notifications: payload.notifications,
    nextCursor: payload.nextCursor,
  };
}

/** Seeds a member's inbox directly through the memory repository the route/service read in tests. */
async function seedNotification(
  recipientId: string,
  notification: {
    id: string;
    createdAt: string;
    type?: NotificationType;
    readAt?: string;
  },
) {
  await getMemoryNotificationRepository().createNotification({
    id: notification.id,
    recipientId,
    type: notification.type ?? "content_hidden",
    title: "Seeded notification",
    body: "Seeded body",
    href: "/community",
    dedupeKey: notification.id,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  });
}

async function unreadCountFor(token: string) {
  const response = await unreadCountRoute(jsonRequest("GET", undefined, token));

  return { status: response.status, unread: ((await response.json()) as { unread: number }).unread };
}

const COMPLETE_APPLICATION = {
  displayName: "Dr. Nadia Islam",
  degrees: [{ degreeType: "PhD", institution: "University of Dhaka", year: "2018" }],
  affiliations: [{ role: "Associate Professor", organization: "CRMH", since: "2021" }],
  portfolio: "Archive Cities of the Bay (2024)",
  specializations: ["history of science"],
  languages: ["bn", "en"],
};

async function submitApplicationFor(token: string) {
  const response = await createMyApplicationRoute(
    jsonRequest("POST", { ...COMPLETE_APPLICATION, status: "submitted" }, token, APPLICATION_URL),
  );

  return ((await response.json()) as { application: { id: string } }).application.id;
}

async function decideFor(token: string, applicationId: string, body: Record<string, unknown>) {
  return decideApplicationRoute(
    jsonRequest("PATCH", body, token, `${APPLICATIONS_URL}/${applicationId}`),
    idContext(applicationId),
  );
}

describe("notification routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetCommunityStoreForTesting();
    resetNotificationStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetSettingsStoreForTesting();
    resetVerificationStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects every unauthenticated notification request with 401", async () => {
    const list = await listNotificationsRoute(jsonRequest("GET"));

    expect(list.status).toBe(401);
    expect(((await list.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const readOne = await markReadRoute(jsonRequest("POST"), idContext("n1"));

    expect(readOne.status).toBe(401);
    expect(((await readOne.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const readAll = await markAllReadRoute(jsonRequest("POST"));

    expect(readAll.status).toBe(401);
    expect(((await readAll.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const count = await unreadCountRoute(jsonRequest("GET"));

    expect(count.status).toBe(401);
    expect(((await count.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const dismiss = await deleteNotificationRoute(jsonRequest("DELETE"), idContext("n1"));

    expect(dismiss.status).toBe(401);
    expect(((await dismiss.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("notifies a thread author when their thread is hidden, delivers it, and lets them read it", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Off-topic thread");

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide", note: "off topic" }, admin.token),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);

    const inbox = await listInbox(member.token);

    expect(inbox.status).toBe(200);
    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0]).toMatchObject({
      recipientId: member.userId,
      type: "content_hidden",
      title: "Your thread was hidden",
      href: "/community",
      dedupeKey: `content_hidden:${threadId}`,
    });
    expect(inbox.notifications[0].readAt).toBeUndefined();

    // The outbound `log` channel double recorded the same outcome.
    const delivered = getLastNotificationMessageForTesting();

    expect(delivered?.subject).toBe("Your thread was hidden");
    expect(delivered?.destination.phoneNumber).toContain("1712345678");

    const notificationId = inbox.notifications[0].id;

    const read = await markReadRoute(
      jsonRequest("POST", undefined, member.token, `${NOTIFICATIONS_URL}/${notificationId}/read`),
      idContext(notificationId),
    );
    const readBody = (await read.json()) as { notification: Notification };

    expect(read.status).toBe(200);
    expect(readBody.notification.readAt).toBeTruthy();

    const again = await markReadRoute(
      jsonRequest("POST", undefined, member.token, `${NOTIFICATIONS_URL}/${notificationId}/read`),
      idContext(notificationId),
    );

    expect(((await again.json()) as { notification: Notification }).notification.readAt).toBe(
      readBody.notification.readAt,
    );

    const afterRead = await listInbox(member.token);

    expect(afterRead.notifications[0].readAt).toBe(readBody.notification.readAt);
  });

  it("notifies a reply author when their reply is hidden", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token);
    const replyId = await createReplyFor(member.token, threadId);

    await moderateReplyRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(replyId));

    const inbox = await listInbox(member.token);

    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0]).toMatchObject({
      type: "content_hidden",
      title: "Your reply was hidden",
      href: `/community/${threadId}`,
      dedupeKey: `content_hidden:${replyId}`,
    });
    expect(getLastNotificationMessageForTesting()?.subject).toBe("Your reply was hidden");
  });

  it("notifies the reporter when their report is resolved", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Reported thread");

    const created = await reportsRoute(
      jsonRequest("POST", { targetType: "thread", targetId: threadId, reason: "spam" }, member.token, REPORTS_URL),
    );
    const reportId = ((await created.json()) as { report: { id: string } }).report.id;

    await resolveReportRoute(
      jsonRequest("POST", { action: "resolve", note: "hidden" }, admin.token),
      idContext(reportId),
    );

    const inbox = await listInbox(member.token);

    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0]).toMatchObject({
      type: "report_resolved",
      title: "Your report was resolved",
      href: "/community",
      dedupeKey: `report_resolved:${reportId}`,
    });
  });

  it("notifies the reporter when their report is dismissed", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Fine thread");

    const created = await reportsRoute(
      jsonRequest("POST", { targetType: "thread", targetId: threadId, reason: "spam" }, member.token, REPORTS_URL),
    );
    const reportId = ((await created.json()) as { report: { id: string } }).report.id;

    await resolveReportRoute(jsonRequest("POST", { action: "dismiss" }, admin.token), idContext(reportId));

    const inbox = await listInbox(member.token);

    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0]).toMatchObject({
      type: "report_dismissed",
      title: "Your report was dismissed",
      dedupeKey: `report_dismissed:${reportId}`,
    });
  });

  it("creates no notification for a non-hiding thread action", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token);

    await moderateThreadRoute(jsonRequest("POST", { action: "lock" }, admin.token), idContext(threadId));
    await moderateThreadRoute(jsonRequest("POST", { action: "unlock" }, admin.token), idContext(threadId));

    const inbox = await listInbox(member.token);

    expect(inbox.notifications).toEqual([]);
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });

  it("does not re-notify when the same thread is hidden again", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token);

    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));
    await moderateThreadRoute(jsonRequest("POST", { action: "restore" }, admin.token), idContext(threadId));
    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));

    const inbox = await listInbox(member.token);

    expect(inbox.notifications).toHaveLength(1);
  });

  it("suppresses the notification when the moderator is the author", async () => {
    const admin = await adminPersona("01710000001");
    const threadId = await createThreadFor(admin.token, "Admin's own thread");

    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));

    const inbox = await listInbox(admin.token);

    expect(inbox.notifications).toEqual([]);
  });

  it("marks all of a member's notifications read and reports the count", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token);
    const replyId = await createReplyFor(member.token, threadId);

    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));
    await moderateReplyRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(replyId));

    const first = await markAllReadRoute(jsonRequest("POST", undefined, member.token));

    expect(first.status).toBe(200);
    expect(((await first.json()) as { updated: number }).updated).toBe(2);

    const second = await markAllReadRoute(jsonRequest("POST", undefined, member.token));

    expect(((await second.json()) as { updated: number }).updated).toBe(0);

    const inbox = await listInbox(member.token);

    expect(inbox.notifications.every((notification) => notification.readAt)).toBe(true);
  });

  it("reports the caller's unread count, decrementing as notifications are read", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token);
    const replyId = await createReplyFor(member.token, threadId);

    expect((await unreadCountFor(member.token)).unread).toBe(0);

    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));
    await moderateReplyRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(replyId));

    // Two unread notifications, and the count reflects the inbox's unread rows.
    const counted = await unreadCountFor(member.token);

    expect(counted.status).toBe(200);
    expect(counted.unread).toBe(2);

    const notificationId = (await listInbox(member.token)).notifications[0].id;

    await markReadRoute(
      jsonRequest("POST", undefined, member.token, `${NOTIFICATIONS_URL}/${notificationId}/read`),
      idContext(notificationId),
    );

    expect((await unreadCountFor(member.token)).unread).toBe(1);

    await markAllReadRoute(jsonRequest("POST", undefined, member.token));

    expect((await unreadCountFor(member.token)).unread).toBe(0);
  });

  it("scopes the unread count to the caller", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const other = await persona("01798765432");
    const threadId = await createThreadFor(member.token);

    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));

    expect((await unreadCountFor(member.token)).unread).toBe(1);
    expect((await unreadCountFor(other.token)).unread).toBe(0);
    expect((await unreadCountFor(admin.token)).unread).toBe(0);
  });

  it("returns 404 when marking another member's notification or an unknown id read", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const other = await persona("01798765432");
    const threadId = await createThreadFor(member.token);

    await moderateThreadRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(threadId));

    const notificationId = (await listInbox(member.token)).notifications[0].id;

    const foreign = await markReadRoute(
      jsonRequest("POST", undefined, other.token, `${NOTIFICATIONS_URL}/${notificationId}/read`),
      idContext(notificationId),
    );

    expect(foreign.status).toBe(404);
    expect(((await foreign.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_NOT_FOUND");

    const missing = await markReadRoute(
      jsonRequest("POST", undefined, member.token, `${NOTIFICATIONS_URL}/missing/read`),
      idContext("missing"),
    );

    expect(missing.status).toBe(404);
    expect(((await missing.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_NOT_FOUND");
  });

  it("keeps the moderation response when notification delivery fails", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Resilient thread");

    vi.spyOn(getLogNotificationChannel(), "send").mockRejectedValue(new Error("gateway down"));

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);
    expect(((await hidden.json()) as { thread: { moderationState: string } }).thread.moderationState).toBe(
      "hidden",
    );

    // The notification was persisted before delivery, so the inbox still records the outcome.
    expect((await listInbox(member.token)).notifications).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("notifies the thread author and prior participants when a reply is posted, never the replier", async () => {
    const author = await persona("01710000001");
    const participant = await persona("01710000002");
    const replier = await persona("01710000003");
    const threadId = await createThreadFor(author.token, "Discuss");

    // The participant's own reply notifies the author only.
    await createReplyFor(participant.token, threadId);

    const authorAfterFirst = await listInbox(author.token);

    expect(authorAfterFirst.notifications).toHaveLength(1);
    expect(authorAfterFirst.notifications[0]).toMatchObject({
      recipientId: author.userId,
      type: "reply_posted",
      title: "New reply in a discussion you're part of",
      href: `/community/${threadId}`,
    });
    expect((await listInbox(participant.token)).notifications).toEqual([]);

    // The replier's later reply notifies the author and the prior participant, not the replier.
    const replyId = await createReplyFor(replier.token, threadId);

    expect((await listInbox(author.token)).notifications).toHaveLength(2);

    const participantInbox = await listInbox(participant.token);

    expect(participantInbox.notifications).toHaveLength(1);
    expect(participantInbox.notifications[0]).toMatchObject({
      type: "reply_posted",
      dedupeKey: `reply_posted:${replyId}`,
    });
    expect((await listInbox(replier.token)).notifications).toEqual([]);
    expect(getLastNotificationMessageForTesting()?.subject).toBe(
      "New reply in a discussion you're part of",
    );
  });

  it("notifies a member once when they are both the thread author and a prior replier", async () => {
    const author = await persona("01710000001");
    const other = await persona("01710000002");
    const threadId = await createThreadFor(author.token, "Thread");

    // The author replies to their own thread: nobody is notified.
    await createReplyFor(author.token, threadId);
    expect((await listInbox(author.token)).notifications).toEqual([]);

    // Another member replies: the author is both the thread author and a prior participant, yet is
    // notified exactly once for that reply.
    await createReplyFor(other.token, threadId);

    const inbox = await listInbox(author.token);

    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0].type).toBe("reply_posted");
  });

  it("does not notify the author of a hidden prior reply", async () => {
    const admin = await adminPersona("01710000001");
    const author = await persona("01710000002");
    const hiddenParticipant = await persona("01710000003");
    const replier = await persona("01710000004");
    const threadId = await createThreadFor(author.token);

    const hiddenReplyId = await createReplyFor(hiddenParticipant.token, threadId);

    await moderateReplyRoute(jsonRequest("POST", { action: "hide" }, admin.token), idContext(hiddenReplyId));
    await createReplyFor(replier.token, threadId);

    // The author is notified; the hidden participant is not re-noticed about the new reply (their
    // only notification is the moderation outcome for their hidden reply).
    expect((await listInbox(author.token)).notifications.some((n) => n.type === "reply_posted")).toBe(true);

    const hiddenInbox = await listInbox(hiddenParticipant.token);

    expect(hiddenInbox.notifications.some((n) => n.type === "reply_posted")).toBe(false);
  });

  it("creates no reply notification when the reply is rejected", async () => {
    const admin = await adminPersona("01710000001");
    const author = await persona("01710000002");
    const other = await persona("01710000003");

    const lockedThreadId = await createThreadFor(author.token, "Locked");

    await moderateThreadRoute(
      jsonRequest("POST", { action: "lock" }, admin.token),
      idContext(lockedThreadId),
    );

    const locked = await createReplyRoute(
      jsonRequest("POST", { body: "too late" }, other.token, THREADS_URL),
      idContext(lockedThreadId),
    );

    expect(locked.status).toBe(409);

    const hiddenThreadId = await createThreadFor(author.token, "Hidden");

    await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token),
      idContext(hiddenThreadId),
    );

    const hidden = await createReplyRoute(
      jsonRequest("POST", { body: "gone" }, other.token, THREADS_URL),
      idContext(hiddenThreadId),
    );

    expect(hidden.status).toBe(404);

    const authorInbox = await listInbox(author.token);

    expect(authorInbox.notifications.some((n) => n.type === "reply_posted")).toBe(false);
  });

  it("keeps the reply response when reply notification delivery fails", async () => {
    const author = await persona("01710000001");
    const replier = await persona("01710000002");
    const threadId = await createThreadFor(author.token, "Resilient thread");

    vi.spyOn(getLogNotificationChannel(), "send").mockRejectedValue(new Error("gateway down"));

    const response = await createReplyRoute(
      jsonRequest("POST", { body: "still works" }, replier.token, THREADS_URL),
      idContext(threadId),
    );

    expect(response.status).toBe(201);
    expect(((await response.json()) as { reply: { body: string } }).reply.body).toBe("still works");

    // The notification was persisted before delivery, so the author's inbox still records it.
    expect((await listInbox(author.token)).notifications).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("notifies the applicant when their scholar application is approved, leaving the response unchanged", async () => {
    const admin = await adminPersona("01710000001");
    const applicant = await persona("01712345678");
    const applicationId = await submitApplicationFor(applicant.token);

    const response = await decideFor(admin.token, applicationId, { status: "approved", reviewNote: "Welcome." });
    const body = (await response.json()) as { application: { status: string } };

    expect(response.status).toBe(200);
    expect(body.application.status).toBe("approved");

    const inbox = await listInbox(applicant.token);

    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0]).toMatchObject({
      recipientId: applicant.userId,
      type: "verification_approved",
      title: "Your scholar verification was approved",
      href: "/scholar-verify",
    });
    expect(inbox.notifications[0].dedupeKey).toMatch(/^verification_approved:.+:.+$/);
    // The notification never carries the review note or the reviewer's identity.
    expect(inbox.notifications[0].body).not.toContain("Welcome.");
    expect(inbox.notifications[0].body).not.toContain(admin.userId);
    expect(getLastNotificationMessageForTesting()?.subject).toBe("Your scholar verification was approved");
  });

  it("notifies the applicant when their scholar application is rejected", async () => {
    const admin = await adminPersona("01710000001");
    const applicant = await persona("01712345678");
    const applicationId = await submitApplicationFor(applicant.token);

    const response = await decideFor(admin.token, applicationId, { status: "rejected", reviewNote: "More evidence." });

    expect(response.status).toBe(200);

    const inbox = await listInbox(applicant.token);

    expect(inbox.notifications).toHaveLength(1);
    expect(inbox.notifications[0]).toMatchObject({
      type: "verification_rejected",
      title: "Your scholar verification was rejected",
      href: "/scholar-verify",
    });
    expect(getLastNotificationMessageForTesting()?.subject).toBe("Your scholar verification was rejected");
  });

  it("notifies again when a rejected application is edited, resubmitted, then decided", async () => {
    const admin = await adminPersona("01710000001");
    const applicant = await persona("01712345678");
    const applicationId = await submitApplicationFor(applicant.token);

    await decideFor(admin.token, applicationId, { status: "rejected" });

    // The applicant edits and resubmits the rejected application.
    const resubmit = await saveMyApplicationRoute(
      jsonRequest("PATCH", { status: "submitted" }, applicant.token, APPLICATION_URL),
    );

    expect(resubmit.status).toBe(200);

    await decideFor(admin.token, applicationId, { status: "approved" });

    const inbox = await listInbox(applicant.token);

    expect(inbox.notifications).toHaveLength(2);
    expect(inbox.notifications.map((n) => n.type).sort()).toEqual([
      "verification_approved",
      "verification_rejected",
    ]);
  });

  it("creates no verification notification when a decision is refused", async () => {
    const admin = await adminPersona("01710000001");
    const applicant = await persona("01712345678");

    // A draft cannot be decided → 409, so the producer never runs.
    const created = await createMyApplicationRoute(
      jsonRequest("POST", COMPLETE_APPLICATION, applicant.token, APPLICATION_URL),
    );
    const applicationId = ((await created.json()) as { application: { id: string } }).application.id;

    const response = await decideFor(admin.token, applicationId, { status: "approved" });

    expect(response.status).toBe(409);
    expect((await listInbox(applicant.token)).notifications).toEqual([]);
  });

  it("suppresses the verification notification when the reviewer is the applicant", async () => {
    const adminApplicant = await adminPersona("01710000001");
    const applicationId = await submitApplicationFor(adminApplicant.token);

    const response = await decideFor(adminApplicant.token, applicationId, { status: "rejected" });

    expect(response.status).toBe(200);
    expect((await listInbox(adminApplicant.token)).notifications).toEqual([]);
  });

  it("keeps the decision response when verification notification delivery fails", async () => {
    const admin = await adminPersona("01710000001");
    const applicant = await persona("01712345678");
    const applicationId = await submitApplicationFor(applicant.token);

    vi.spyOn(getLogNotificationChannel(), "send").mockRejectedValue(new Error("gateway down"));

    const response = await decideFor(admin.token, applicationId, { status: "rejected" });

    expect(response.status).toBe(200);
    expect(((await response.json()) as { application: { status: string } }).application.status).toBe("rejected");

    // The notification was persisted before delivery, so the applicant's inbox still records it.
    expect((await listInbox(applicant.token)).notifications).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("creates no notification when the recipient turned system push off", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Muted push thread");

    await setPreferencesFor(member.userId, { systemPush: false });

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);
    expect((await listInbox(member.token)).notifications).toEqual([]);
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });

  it("keeps the in-app row but drops the email contact point when email dispatch is off", async () => {
    const admin = await adminPersona("01710000001");
    const registered = await provisionUser({
      phoneNumber: "01712345678",
      displayName: "Community Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
      email: "member@example.com",
    });
    const member = { token: registered.tokens.accessToken, userId: registered.user.id };
    const threadId = await createThreadFor(member.token, "Muted email thread");

    await setPreferencesFor(member.userId, { emailDispatch: false });

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);
    expect((await listInbox(member.token)).notifications).toHaveLength(1);

    const delivered = getLastNotificationMessageForTesting();

    expect(delivered?.destination.phoneNumber).toContain("1712345678");
    expect(delivered?.destination.email).toBeUndefined();
  });

  it("delivers as normal when the recipient's preferences cannot be read", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Resilient preferences");

    vi.spyOn(getMemorySettingsRepository(), "getPreferences").mockRejectedValue(new Error("store down"));

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);
    expect(
      ((await hidden.json()) as { thread: { moderationState: string } }).thread.moderationState,
    ).toBe("hidden");

    // Best-effort: the read failure is logged and swallowed, and the notification is still delivered.
    expect((await listInbox(member.token)).notifications).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("creates no verification notification when the applicant turned system push off", async () => {
    const admin = await adminPersona("01710000001");
    const applicant = await persona("01712345678");
    const applicationId = await submitApplicationFor(applicant.token);

    await setPreferencesFor(applicant.userId, { systemPush: false });

    const response = await decideFor(admin.token, applicationId, { status: "approved" });

    expect(response.status).toBe(200);
    expect((await listInbox(applicant.token)).notifications).toEqual([]);
  });

  it("round-trips the derived category on a persisted notification", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Categorized thread");

    await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token),
      idContext(threadId),
    );

    const inbox = await listInbox(member.token);

    expect(inbox.status).toBe(200);
    expect(inbox.notifications).toHaveLength(1);
    // `content_hidden` maps to the `community` bucket via `categoryForType`, stamped on the row.
    expect(inbox.notifications[0]).toMatchObject({
      type: "content_hidden",
      category: "community",
    });
  });

  it("pages the inbox newest-first and resumes strictly after the returned cursor", async () => {
    const member = await persona("01712345678");

    await seedNotification(member.userId, { id: "seed-0", createdAt: "2026-01-01T00:00:00.000Z" });
    await seedNotification(member.userId, { id: "seed-1", createdAt: "2026-01-02T00:00:00.000Z" });
    await seedNotification(member.userId, { id: "seed-2", createdAt: "2026-01-03T00:00:00.000Z" });

    const first = await listInbox(member.token, "limit=2");

    expect(first.status).toBe(200);
    expect(first.notifications.map((notification) => notification.id)).toEqual(["seed-2", "seed-1"]);
    expect(first.nextCursor).toEqual({ createdAt: "2026-01-02T00:00:00.000Z", id: "seed-1" });

    const cursor = first.nextCursor;

    if (!cursor) {
      throw new Error("expected a next-page cursor");
    }

    const second = await listInbox(
      member.token,
      `limit=2&beforeCreatedAt=${encodeURIComponent(cursor.createdAt)}&beforeId=${cursor.id}`,
    );

    // The cursor resumes strictly after `seed-1`, so no row is repeated and none is skipped.
    expect(second.notifications.map((notification) => notification.id)).toEqual(["seed-0"]);
    expect(second.nextCursor).toBeNull();
  });

  it("narrows the inbox by category and by unread server-side", async () => {
    const member = await persona("01712345678");

    await seedNotification(member.userId, {
      id: "s0",
      type: "content_approved",
      createdAt: "2026-01-03T00:00:00.000Z",
    });
    await seedNotification(member.userId, {
      id: "s1",
      type: "reply_posted",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    await seedNotification(member.userId, {
      id: "s2",
      type: "security_new_device",
      createdAt: "2026-01-01T00:00:00.000Z",
      readAt: "2026-01-04T00:00:00.000Z",
    });

    const community = await listInbox(member.token, "category=community");

    expect(community.notifications.map((notification) => notification.id)).toEqual(["s1"]);

    const security = await listInbox(member.token, "category=security");

    expect(security.notifications.map((notification) => notification.id)).toEqual(["s2"]);

    const unread = await listInbox(member.token, "unread=true");

    expect(unread.notifications.map((notification) => notification.id)).toEqual(["s0", "s1"]);

    const all = await listInbox(member.token, "unread=false");

    expect(all.notifications.map((notification) => notification.id)).toEqual(["s0", "s1", "s2"]);
  });

  it("hard-deletes the caller's notification and reports it removed", async () => {
    const member = await persona("01712345678");

    await seedNotification(member.userId, { id: "drop", createdAt: "2026-01-01T00:00:00.000Z" });

    const response = await deleteNotificationRoute(
      jsonRequest("DELETE", undefined, member.token, `${NOTIFICATIONS_URL}/drop`),
      idContext("drop"),
    );

    expect(response.status).toBe(200);
    expect(((await response.json()) as { removed: boolean }).removed).toBe(true);

    expect((await listInbox(member.token)).notifications).toEqual([]);
  });

  it("returns 404 when dismissing another member's notification or an unknown id", async () => {
    const member = await persona("01712345678");
    const other = await persona("01798765432");

    await seedNotification(member.userId, { id: "owned", createdAt: "2026-01-01T00:00:00.000Z" });

    const foreign = await deleteNotificationRoute(
      jsonRequest("DELETE", undefined, other.token, `${NOTIFICATIONS_URL}/owned`),
      idContext("owned"),
    );

    expect(foreign.status).toBe(404);
    expect(((await foreign.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_NOT_FOUND");

    const missing = await deleteNotificationRoute(
      jsonRequest("DELETE", undefined, member.token, `${NOTIFICATIONS_URL}/missing`),
      idContext("missing"),
    );

    expect(missing.status).toBe(404);
    expect(((await missing.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_NOT_FOUND");

    // The refused foreign dismiss left the owner's row in place.
    expect((await listInbox(member.token)).notifications).toHaveLength(1);
  });
});
