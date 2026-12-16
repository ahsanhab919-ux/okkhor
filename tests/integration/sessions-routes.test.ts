import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as cancelSessionRoute } from "@/app/api/sessions/[id]/cancel/route";
import { GET as getSessionRoute, PATCH as updateSessionRoute } from "@/app/api/sessions/[id]/route";
import { POST as rsvpRoute } from "@/app/api/sessions/[id]/rsvp/route";
import { GET as listSessionsRoute, POST as createSessionRoute } from "@/app/api/sessions/route";
import { getMemoryContentRepository, resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getLastNotificationMessageForTesting,
  getLogNotificationChannel,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import type { JournalClubSession } from "@/src/modules/sessions/domain/session-types";
import { resetSessionStoreForTesting } from "@/src/modules/sessions/infrastructure/session-store";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

const SESSIONS_URL = "http://localhost/api/sessions";
const FUTURE = "2030-01-01T09:00:00.000Z";
const LATER = "2030-02-01T09:00:00.000Z";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: string, body?: unknown, token?: string, url: string = SESSIONS_URL) {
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
    displayName: "Session Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function publishItem(id: string, status: "draft" | "published" = "published") {
  await getMemoryContentRepository().createItem({
    id,
    title: "Sediment cores reveal rapid shifts",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
    sourceLanguage: "en",
    tags: ["climate"],
    status,
    publishedAt: status === "published" ? "2026-02-10T00:00:00.000Z" : undefined,
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  });
}

async function scheduleFor(token: string, overrides: Record<string, unknown> = {}) {
  const response = await createSessionRoute(
    jsonRequest("POST", {
      researchItemId: "item-1",
      title: "Reading the Lothal record",
      scheduledAt: FUTURE,
      location: "https://meet.example.com/okkhor",
      ...overrides,
    }, token),
  );

  return { status: response.status, body: (await response.json()) as { session: JournalClubSession } };
}

async function rsvpFor(token: string, sessionId: string, status: "going" | "not_going") {
  const response = await rsvpRoute(jsonRequest("POST", { status }, token, `${SESSIONS_URL}/${sessionId}/rsvp`), idContext(sessionId));

  return response.status;
}

describe("sessions routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetSessionStoreForTesting();
    resetNotificationStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetSettingsStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects every unauthenticated sessions request with 401", async () => {
    const list = await listSessionsRoute(jsonRequest("GET"));
    const detail = await getSessionRoute(jsonRequest("GET"), idContext("s1"));
    const create = await createSessionRoute(jsonRequest("POST", {}));
    const edit = await updateSessionRoute(jsonRequest("PATCH", { title: "x" }), idContext("s1"));
    const cancel = await cancelSessionRoute(jsonRequest("POST"), idContext("s1"));
    const rsvp = await rsvpRoute(jsonRequest("POST", { status: "going" }), idContext("s1"));

    for (const response of [list, detail, create, edit, cancel, rsvp]) {
      expect(response.status).toBe(401);
      expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
    }
  });

  it("lets a scholar schedule on a published item and rejects a learner and an unpublished item", async () => {
    await publishItem("item-1");
    await publishItem("item-draft", "draft");

    const learner = await persona("01712345678");
    const scholar = await persona("01710000001", ["scholar"]);

    const forbidden = await scheduleFor(learner.token);

    expect(forbidden.status).toBe(403);
    expect((forbidden.body as unknown as ErrorPayload).error.code).toBe("SESSION_FORBIDDEN");

    const draft = await scheduleFor(scholar.token, { researchItemId: "item-draft" });

    expect(draft.status).toBe(400);
    expect((draft.body as unknown as ErrorPayload).error.code).toBe("SESSION_VALIDATION_FAILED");

    const unknown = await scheduleFor(scholar.token, { researchItemId: "nope" });

    expect(unknown.status).toBe(400);

    const created = await scheduleFor(scholar.token);

    expect(created.status).toBe(201);
    expect(created.body.session.status).toBe("scheduled");
  });

  it("returns the detail with the going count and the caller's RSVP as members RSVP", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const learner = await persona("01712345678");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    expect(await rsvpFor(learner.token, sessionId, "going")).toBe(200);

    const detail = await getSessionRoute(jsonRequest("GET", undefined, learner.token, `${SESSIONS_URL}/${sessionId}`), idContext(sessionId));
    const payload = (await detail.json()) as { session: { goingCount: number; callerRsvp?: string } };

    expect(payload.session.goingCount).toBe(1);
    expect(payload.session.callerRsvp).toBe("going");

    expect(await rsvpFor(learner.token, sessionId, "not_going")).toBe(200);

    const after = await getSessionRoute(jsonRequest("GET", undefined, learner.token, `${SESSIONS_URL}/${sessionId}`), idContext(sessionId));
    const afterPayload = (await after.json()) as { session: { goingCount: number; callerRsvp?: string } };

    expect(afterPayload.session.goingCount).toBe(0);
    expect(afterPayload.session.callerRsvp).toBe("not_going");
  });

  it("rejects another member's edit and cancel with 403", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const other = await persona("01712345679", ["scholar"]);

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    const edit = await updateSessionRoute(jsonRequest("PATCH", { title: "Hijacked" }, other.token, `${SESSIONS_URL}/${sessionId}`), idContext(sessionId));

    expect(edit.status).toBe(403);
    expect(((await edit.json()) as ErrorPayload).error.code).toBe("SESSION_FORBIDDEN");

    const cancel = await cancelSessionRoute(jsonRequest("POST", undefined, other.token, `${SESSIONS_URL}/${sessionId}/cancel`), idContext(sessionId));

    expect(cancel.status).toBe(403);
  });

  it("confirms the member once when they RSVP going and does not re-notify on a repeat", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const learner = await persona("01712345678");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    await rsvpFor(learner.token, sessionId, "going");
    await rsvpFor(learner.token, sessionId, "going");

    const inbox = await listNotifications({ id: learner.userId });
    const confirmed = inbox.filter((notification) => notification.type === "session_confirmed");

    expect(confirmed).toHaveLength(1);
    expect(confirmed[0]).toMatchObject({
      recipientId: learner.userId,
      href: `/sessions/${sessionId}`,
      dedupeKey: `session_confirmed:${sessionId}:${learner.userId}`,
    });
    expect(getLastNotificationMessageForTesting()?.subject).toBe("You're registered");
  });

  it("confirms every member who RSVPs going to the same session, once each", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const first = await persona("01712345678");
    const second = await persona("01712345679");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    expect(await rsvpFor(first.token, sessionId, "going")).toBe(200);
    expect(await rsvpFor(second.token, sessionId, "going")).toBe(200);

    const firstInbox = await listNotifications({ id: first.userId });
    const secondInbox = await listNotifications({ id: second.userId });

    // The member id is part of the dedupe key, so the second member is not silently dropped.
    expect(firstInbox.filter((n) => n.type === "session_confirmed")).toHaveLength(1);
    expect(secondInbox.filter((n) => n.type === "session_confirmed")).toHaveLength(1);

    // A repeat RSVP from either member does not produce a second confirmation for that member.
    await rsvpFor(first.token, sessionId, "going");

    const afterBox = await listNotifications({ id: first.userId });

    expect(afterBox.filter((n) => n.type === "session_confirmed")).toHaveLength(1);
  });

  it("notifies every going registrant when the host reschedules", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const learner = await persona("01712345678");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    await rsvpFor(learner.token, sessionId, "going");

    const edit = await updateSessionRoute(
      jsonRequest("PATCH", { scheduledAt: LATER }, scholar.token, `${SESSIONS_URL}/${sessionId}`),
      idContext(sessionId),
    );

    expect(edit.status).toBe(200);

    const learnerInbox = await listNotifications({ id: learner.userId });
    const updated = learnerInbox.filter((notification) => notification.type === "session_updated");

    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({
      recipientId: learner.userId,
      dedupeKey: `session_updated:${sessionId}:${LATER}`,
    });

    // A repeat edit to the same time is a no-op and notifies no one again.
    await updateSessionRoute(
      jsonRequest("PATCH", { scheduledAt: LATER }, scholar.token, `${SESSIONS_URL}/${sessionId}`),
      idContext(sessionId),
    );

    const after = await listNotifications({ id: learner.userId });

    expect(after.filter((notification) => notification.type === "session_updated")).toHaveLength(1);
  });

  it("notifies every going registrant on cancel, and does not re-notify on a repeat cancel", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const learner = await persona("01712345678");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    await rsvpFor(learner.token, sessionId, "going");

    const cancel = await cancelSessionRoute(jsonRequest("POST", undefined, scholar.token, `${SESSIONS_URL}/${sessionId}/cancel`), idContext(sessionId));
    const cancelled = (await cancel.json()) as { session: JournalClubSession };

    expect(cancel.status).toBe(200);
    expect(cancelled.session.status).toBe("cancelled");
    expect(cancelled.session.cancelledAt).toBeTruthy();

    const repeat = await cancelSessionRoute(jsonRequest("POST", undefined, scholar.token, `${SESSIONS_URL}/${sessionId}/cancel`), idContext(sessionId));

    expect(repeat.status).toBe(200);

    const inbox = await listNotifications({ id: learner.userId });

    expect(inbox.filter((notification) => notification.type === "session_cancelled")).toHaveLength(1);
  });

  it("creates no confirmation when the member turned system push off", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const learner = await persona("01712345678");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    await getMemorySettingsRepository().upsertPreferences({
      userId: learner.userId,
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

    expect(await rsvpFor(learner.token, sessionId, "going")).toBe(200);
    expect(await listNotifications({ id: learner.userId })).toHaveLength(0);
    expect(getLastNotificationMessageForTesting()).toBeUndefined();
  });

  it("keeps the confirmation but drops the email contact point when email dispatch is off", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const registered = await provisionUser({
      phoneNumber: "01712345678",
      displayName: "Session Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
      email: "learner@example.com",
    });
    const learner = { token: registered.tokens.accessToken, userId: registered.user.id };

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    await getMemorySettingsRepository().upsertPreferences({
      userId: learner.userId,
      theme: "dark",
      fontScale: 16,
      emailDispatch: false,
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
    });

    expect(await rsvpFor(learner.token, sessionId, "going")).toBe(200);

    const inbox = await listNotifications({ id: learner.userId });

    expect(inbox.filter((notification) => notification.type === "session_confirmed")).toHaveLength(1);

    const delivered = getLastNotificationMessageForTesting();

    expect(delivered?.destination.phoneNumber).toContain("1712345678");
    expect(delivered?.destination.email).toBeUndefined();
  });

  it("keeps the session response when notification delivery fails", async () => {
    await publishItem("item-1");
    const scholar = await persona("01710000001", ["scholar"]);
    const learner = await persona("01712345678");

    const { body } = await scheduleFor(scholar.token);
    const sessionId = body.session.id;

    await rsvpFor(learner.token, sessionId, "going");

    vi.spyOn(getLogNotificationChannel(), "send").mockRejectedValue(new Error("gateway down"));

    const cancel = await cancelSessionRoute(jsonRequest("POST", undefined, scholar.token, `${SESSIONS_URL}/${sessionId}/cancel`), idContext(sessionId));
    const cancelled = (await cancel.json()) as { session: JournalClubSession };

    expect(cancel.status).toBe(200);
    expect(cancelled.session.status).toBe("cancelled");

    // Persisted before delivery, so the inbox still records the outcome.
    const inbox = await listNotifications({ id: learner.userId });

    expect(inbox.filter((notification) => notification.type === "session_cancelled")).toHaveLength(1);
    expect(console.error).toHaveBeenCalled();
  });
});
