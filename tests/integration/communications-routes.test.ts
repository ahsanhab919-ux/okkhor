import { NextRequest } from "next/server";
import { vi } from "vitest";

import { PATCH as patchCommunicationsRoute, POST as postCommunicationsRoute } from "@/app/api/communications/route";
import { GET as listNotificationsRoute } from "@/app/api/notifications/route";
import {
  getAnnouncementStore,
  resetAnnouncementStoreForTesting,
} from "@/src/modules/communications/infrastructure/announcement-store";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type { Notification } from "@/src/modules/notifications/domain/notification-types";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getLogNotificationChannel,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

const COMMUNICATIONS_URL = "http://localhost/api/communications";
const NOTIFICATIONS_URL = "http://localhost/api/notifications";

type ErrorPayload = {
  error: { code: string };
};

type AnnouncementPayload = {
  announcement: { id: string; status: string; segment: string; title: string; channel: string };
};

function jsonRequest(method: "POST" | "PATCH", body?: unknown, token?: string, url: string = COMMUNICATIONS_URL) {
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

async function persona(phoneNumber: string, roles: UserRole[] = ["learner"]) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Broadcast Center Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function adminPersona(phoneNumber: string, scopes: string[] = ["communications"]) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Broadcast Center Admin",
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

async function composeFor(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<{ status: number; announcement: AnnouncementPayload["announcement"] }> {
  const response = await postCommunicationsRoute(
    jsonRequest("POST", {
      title: "December schedule",
      body: "Journal club moves to Thursday.",
      segment: "all",
      channel: "in_app",
      ...overrides,
    }, token),
  );

  return { status: response.status, announcement: ((await response.json()) as AnnouncementPayload).announcement };
}

async function setStatusFor(token: string, id: string, status: string) {
  return patchCommunicationsRoute(jsonRequest("PATCH", { id, status }, token));
}

async function listInbox(token: string) {
  const request = new NextRequest(NOTIFICATIONS_URL, { method: "GET" });

  request.cookies.set(ACCESS_TOKEN_COOKIE, token);

  const response = await listNotificationsRoute(request);

  return {
    status: response.status,
    notifications: ((await response.json()) as { notifications: Notification[] }).notifications,
  };
}

describe("communications routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetAnnouncementStoreForTesting();
    resetNotificationStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetSettingsStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects an unauthenticated submission with 401", async () => {
    const response = await postCommunicationsRoute(
      jsonRequest("POST", { title: "T", body: "B", segment: "all", channel: "in_app" }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a non-administrator with 403 and stores nothing", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await postCommunicationsRoute(
      jsonRequest("POST", { title: "T", body: "B", segment: "all", channel: "in_app" }, member.token),
    );

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNICATIONS_FORBIDDEN");
    expect(getAnnouncementStore().announcements).toHaveLength(0);
  });

  it("composes an administrator's announcement as a draft with 201", async () => {
    const admin = await adminPersona("01712345678");

    const { status, announcement } = await composeFor(admin.token);

    expect(status).toBe(201);
    expect(announcement.status).toBe("draft");
    expect(announcement.title).toBe("December schedule");
    expect(announcement.segment).toBe("all");
    expect(announcement.channel).toBe("in_app");
    expect(announcement.id).toHaveLength(36);

    expect(getAnnouncementStore().announcements[0]?.createdBy).toBe(admin.userId);
  });

  it("rejects an empty message with 400 and stores nothing", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postCommunicationsRoute(
      jsonRequest("POST", { title: "T", body: "", segment: "all", channel: "in_app" }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNICATIONS_VALIDATION_FAILED");
    expect(getAnnouncementStore().announcements).toHaveLength(0);
  });

  it("publishes a draft and delivers one announcement to every member of the segment", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01710000002", ["learner"]);
    const scholar = await persona("01710000003", ["scholar"]);

    const { announcement } = await composeFor(admin.token, { title: "December schedule" });
    const response = await setStatusFor(admin.token, announcement.id, "published");

    expect(response.status).toBe(200);
    expect(((await response.json()) as AnnouncementPayload).announcement.status).toBe("published");

    for (const token of [member.token, scholar.token]) {
      const inbox = await listInbox(token);

      expect(inbox.notifications).toHaveLength(1);
      expect(inbox.notifications[0]).toMatchObject({
        type: "announcement",
        title: "December schedule",
        href: "/notifications",
        dedupeKey: `announcement:${announcement.id}`,
      });
      expect(inbox.notifications[0].readAt).toBeUndefined();
    }

    // The composing administrator is a member too, so the `all` broadcast reaches them.
    expect((await listInbox(admin.token)).notifications).toHaveLength(1);
  });

  it("targets only scholars when the scholar segment is chosen", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01710000002", ["learner"]);
    const scholar = await persona("01710000003", ["scholar"]);

    const { announcement } = await composeFor(admin.token, { segment: "scholars" });

    await setStatusFor(admin.token, announcement.id, "published");

    expect((await listInbox(scholar.token)).notifications).toHaveLength(1);
    expect((await listInbox(member.token)).notifications).toEqual([]);
  });

  it("does not duplicate notifications when an announcement is reopened and republished", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01710000002", ["learner"]);

    const { announcement } = await composeFor(admin.token);

    await setStatusFor(admin.token, announcement.id, "published");
    await setStatusFor(admin.token, announcement.id, "draft");
    await setStatusFor(admin.token, announcement.id, "published");

    expect((await listInbox(member.token)).notifications).toHaveLength(1);
  });

  it("delivers nothing when an announcement is only saved as a draft", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01710000002", ["learner"]);

    await composeFor(admin.token);

    expect((await listInbox(member.token)).notifications).toEqual([]);
  });

  it("returns 404 when the announcement to advance does not exist", async () => {
    const admin = await adminPersona("01712345678");

    const response = await setStatusFor(admin.token, "missing", "published");

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNICATIONS_NOT_FOUND");
  });

  it("refuses a non-administrator's status change with 403", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await setStatusFor(member.token, "a-1", "published");

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNICATIONS_FORBIDDEN");
  });

  it("skips a recipient who turned system push off while still reaching the others", async () => {
    const admin = await adminPersona("01710000001");
    const muted = await persona("01710000002", ["learner"]);
    const other = await persona("01710000003", ["scholar"]);

    await getMemorySettingsRepository().upsertPreferences({
      userId: muted.userId,
      theme: "dark",
      fontScale: 16,
      emailDispatch: true,
      systemPush: false,
      weeklyRoundups: false,
      screenReaderOptimized: false,
      notifySecurity: true,
      notifyMembership: true,
      notifyContent: true,
      notifyCommunity: true,
      notifySessions: true,
      brandSound: true,
      updatedAt: "2026-11-29T00:00:00.000Z",
    });

    const { announcement } = await composeFor(admin.token);
    const response = await setStatusFor(admin.token, announcement.id, "published");

    expect(response.status).toBe(200);
    expect((await listInbox(muted.token)).notifications).toEqual([]);
    expect((await listInbox(other.token)).notifications).toHaveLength(1);
  });

  it("keeps the publish response when announcement delivery fails", async () => {
    const admin = await adminPersona("01710000001");
    const member = await persona("01710000002", ["learner"]);

    const { announcement } = await composeFor(admin.token);

    vi.spyOn(getLogNotificationChannel(), "send").mockRejectedValue(new Error("gateway down"));

    const response = await setStatusFor(admin.token, announcement.id, "published");

    expect(response.status).toBe(200);
    expect(((await response.json()) as AnnouncementPayload).announcement.status).toBe("published");

    // The notification was persisted before delivery, so the inbox still records the announcement.
    expect((await listInbox(member.token)).notifications).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });
});
