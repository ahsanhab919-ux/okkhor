import { NextRequest } from "next/server";

import { GET as getActionsRoute, POST as postActionRoute } from "@/app/api/operational-calendar/actions/route";
import { GET as getEventsRoute, POST as postEventRoute } from "@/app/api/operational-calendar/events/route";
import { GET as getReadinessRoute } from "@/app/api/operational-calendar/readiness/route";
import {
  getOperationalCalendarStore,
  resetOperationalCalendarStoreForTesting,
} from "@/src/modules/operational-calendar/infrastructure/calendar-store";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

const EVENTS_URL = "http://localhost/api/operational-calendar/events";
const READINESS_URL = "http://localhost/api/operational-calendar/readiness";
const ACTIONS_URL = "http://localhost/api/operational-calendar/actions";

type ErrorPayload = {
  error: { code: string };
};

type EventPayload = {
  event: { id: string; name: string; windowStart: string; confidence: string; criticalPaths: string[] };
};

type ReadinessViewEntry = {
  event: { id: string; name: string };
  readiness: { state: string; leadTimeHours: number };
  checklist: { preWindow: string[]; twentyFourHour: string[]; duringWindow: string[]; exitCriteria: string[] };
  actions: { kind: string; reversible: boolean }[];
};

type ActionPayload = {
  action: { id: string; eventId: string; kind: string; confirmedBy: string; createdAt: string };
};

function jsonRequest(method: "POST" | "GET", url: string, body?: unknown, token?: string) {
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

async function persona(phoneNumber: string, roles: UserRole[]) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Calendar Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function adminPersona(phoneNumber: string) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Calendar Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "task-manager",
    grantedBy: grant.user.id,
  });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return { token: refreshed.tokens.accessToken, userId: grant.user.id };
}

function eventPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "Eid-ul-Fitr 2027",
    windowStart: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    windowEnd: new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString(),
    timezone: "Asia/Dhaka",
    region: "BD",
    recurrence: "annual",
    recurrenceRule: "per-year lunar date",
    confidence: "high",
    expectedImpact: "high",
    owner: "Engineering Lead",
    ...overrides,
  };
}

describe("operational-calendar routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetOperationalCalendarStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("rejects an unauthenticated submission with 401", async () => {
    const response = await postEventRoute(jsonRequest("POST", EVENTS_URL, eventPayload()));

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a non-administrator with 403 and stores nothing", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await postEventRoute(jsonRequest("POST", EVENTS_URL, eventPayload(), member.token));

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CALENDAR_FORBIDDEN");
    expect(getOperationalCalendarStore().events).toHaveLength(0);
  });

  it("records an administrator's event with 201 and lists it", async () => {
    const admin = await adminPersona("01712345678");

    const created = await postEventRoute(jsonRequest("POST", EVENTS_URL, eventPayload(), admin.token));
    const payload = (await created.json()) as EventPayload;

    expect(created.status).toBe(201);
    expect(payload.event.id).toHaveLength(36);
    expect(payload.event.name).toBe("Eid-ul-Fitr 2027");
    expect(payload.event.confidence).toBe("high");
    expect(payload.event.criticalPaths).toEqual([]);
    expect(getOperationalCalendarStore().events).toHaveLength(1);

    const listed = await getEventsRoute(jsonRequest("GET", EVENTS_URL, undefined, admin.token));
    const listPayload = (await listed.json()) as { events: EventPayload["event"][] };

    expect(listed.status).toBe(200);
    expect(listPayload.events).toHaveLength(1);
    expect(listPayload.events[0]?.id).toBe(payload.event.id);
  });

  it("marks an event open inside its lead window and scheduled when far out", async () => {
    const admin = await adminPersona("01712345678");

    await postEventRoute(jsonRequest("POST", EVENTS_URL, eventPayload(), admin.token));
    await postEventRoute(
      jsonRequest(
        "POST",
        EVENTS_URL,
        eventPayload({
          name: "Exam season 2027",
          windowStart: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          windowEnd: new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString(),
        }),
        admin.token,
      ),
    );

    const response = await getReadinessRoute(jsonRequest("GET", READINESS_URL, undefined, admin.token));
    const payload = (await response.json()) as { view: ReadinessViewEntry[] };

    expect(response.status).toBe(200);

    const open = payload.view.find((entry) => entry.event.name === "Eid-ul-Fitr 2027");
    const scheduled = payload.view.find((entry) => entry.event.name === "Exam season 2027");

    expect(open?.readiness.state).toBe("open");
    expect(open?.readiness.leadTimeHours).toBe(72);
    expect(scheduled?.readiness.state).toBe("scheduled");
    expect(payload.view[0]?.event.name).toBe("Eid-ul-Fitr 2027");

    // The view carries the fixed §5 checklist and the three §6 actions beside each event.
    expect(open?.checklist.preWindow.length).toBeGreaterThan(0);
    expect(open?.checklist.exitCriteria.length).toBeGreaterThan(0);
    expect(open?.actions).toHaveLength(3);
    expect(open?.actions.every((action) => action.reversible)).toBe(true);
  });

  it("records a confirmed preparation action and lists it per event", async () => {
    const admin = await adminPersona("01712345678");

    const created = (await (
      await postEventRoute(jsonRequest("POST", EVENTS_URL, eventPayload(), admin.token))
    ).json()) as EventPayload;

    const response = await postActionRoute(
      jsonRequest("POST", ACTIONS_URL, { eventId: created.event.id, kind: "warm_cache", note: "Warmed at T-24h." }, admin.token),
    );
    const payload = (await response.json()) as ActionPayload;

    expect(response.status).toBe(201);
    expect(payload.action.id).toHaveLength(36);
    expect(payload.action.kind).toBe("warm_cache");
    expect(payload.action.confirmedBy).toBe(admin.userId);
    expect(payload.action.createdAt).toBeTypeOf("string");
    expect(getOperationalCalendarStore().actions).toHaveLength(1);

    const listed = await getActionsRoute(
      jsonRequest("GET", `${ACTIONS_URL}?eventId=${created.event.id}`, undefined, admin.token),
    );
    const listPayload = (await listed.json()) as { actions: ActionPayload["action"][] };

    expect(listed.status).toBe(200);
    expect(listPayload.actions).toHaveLength(1);
    expect(listPayload.actions[0]?.id).toBe(payload.action.id);
  });

  it("returns 404 when recording an action against an unknown event", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postActionRoute(
      jsonRequest("POST", ACTIONS_URL, { eventId: "missing", kind: "warm_manifest" }, admin.token),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CALENDAR_NOT_FOUND");
  });
});
