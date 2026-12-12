import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  cancelSession,
  createSession,
  getSessionDetail,
  listGoingRsvpsBySessionId,
  listSessions,
  setRsvp,
  updateSession,
} from "@/src/modules/sessions/application/session-service";
import { canHostSession } from "@/src/modules/sessions/domain/session-authorization";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import {
  createSessionSchema,
  listSessionsSchema,
  setRsvpSchema,
  updateSessionSchema,
} from "@/src/modules/sessions/domain/session-schemas";
import type { SessionActor } from "@/src/modules/sessions/domain/session-types";
import {
  getMemorySessionRepository,
  resetSessionStoreForTesting,
} from "@/src/modules/sessions/infrastructure/session-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const host: SessionActor = { id: "u-host", roles: ["scholar"], claims: memberClaims("u-host", ["scholar"]) };
const learner: SessionActor = { id: "u-learner", roles: ["learner"], claims: memberClaims("u-learner", ["learner"]) };
const admin: SessionActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["community-manager"]),
};
const other: SessionActor = { id: "u-other", roles: ["learner"], claims: memberClaims("u-other", ["learner"]) };

const FUTURE = "2030-01-01T09:00:00.000Z";
const LATER = "2030-02-01T09:00:00.000Z";
const PAST = "2020-01-01T09:00:00.000Z";

function scheduleInput(overrides: Record<string, unknown> = {}) {
  return {
    researchItemId: "item-1",
    title: "Reading the Lothal record",
    scheduledAt: FUTURE,
    location: "https://meet.example.com/okkhor",
    ...overrides,
  };
}

describe("sessions domain rules", () => {
  it("validates the schedule payload", () => {
    expect(createSessionSchema.parse(scheduleInput()).title).toBe("Reading the Lothal record");
    expect(() => createSessionSchema.parse(scheduleInput({ title: "" }))).toThrow();
    expect(() => createSessionSchema.parse(scheduleInput({ location: "" }))).toThrow();
    expect(() => createSessionSchema.parse(scheduleInput({ researchItemId: "" }))).toThrow();
    expect(() => createSessionSchema.parse(scheduleInput({ scheduledAt: "not-a-date" }))).toThrow();
    expect(() => createSessionSchema.parse(scheduleInput({ durationMinutes: 0 }))).toThrow();
  });

  it("accepts a partial edit payload", () => {
    expect(updateSessionSchema.parse({})).toEqual({});
    expect(updateSessionSchema.parse({ title: "New title" }).title).toBe("New title");
    expect(() => updateSessionSchema.parse({ durationMinutes: -5 })).toThrow();
  });

  it("accepts only going/not_going and clamps the list limit", () => {
    expect(setRsvpSchema.parse({ status: "going" }).status).toBe("going");
    expect(setRsvpSchema.parse({ status: "not_going" }).status).toBe("not_going");
    expect(() => setRsvpSchema.parse({ status: "maybe" })).toThrow();

    expect(listSessionsSchema.parse({}).limit).toBe(20);
    expect(listSessionsSchema.parse({ limit: 5 }).limit).toBe(5);
    expect(listSessionsSchema.parse({ limit: 999 }).limit).toBe(50);
    expect(listSessionsSchema.parse({ limit: -1 }).limit).toBe(20);
  });

  it("lets member scholars host, but not learners or staff", () => {
    expect(canHostSession(memberClaims("u-host", ["scholar"]))).toBe(true);
    expect(canHostSession(staffClaims("u-admin", "admin", ["community-manager"]))).toBe(false);
    expect(canHostSession(memberClaims("u-learner", ["learner"]))).toBe(false);
    expect(canHostSession(memberClaims("u-none", []))).toBe(false);
  });
});

describe("sessions service", () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
  });

  it("rejects a learner and a past time, and stores a valid future session", async () => {
    await expect(createSession(learner, scheduleInput())).rejects.toMatchObject({
      code: "SESSION_FORBIDDEN",
      status: 403,
    });

    await expect(createSession(host, scheduleInput({ scheduledAt: PAST }))).rejects.toMatchObject({
      code: "SESSION_VALIDATION_FAILED",
      status: 400,
    });

    const session = await createSession(host, scheduleInput());

    expect(session.hostId).toBe("u-host");
    expect(session.status).toBe("scheduled");
    expect(session.durationMinutes).toBe(60);
    expect(session.cancelledAt).toBeUndefined();
  });

  it("lets only the host or an admin edit, and rejects editing a cancelled session", async () => {
    const session = await createSession(host, scheduleInput());

    await expect(updateSession(other, session.id, { title: "x" })).rejects.toMatchObject({
      code: "SESSION_FORBIDDEN",
      status: 403,
    });

    const adminEdit = await updateSession(admin, session.id, { title: "Admin renamed" });

    expect(adminEdit.session.title).toBe("Admin renamed");
    expect(adminEdit.scheduledAtChanged).toBe(false);

    const hostEdit = await updateSession(host, session.id, { scheduledAt: LATER });

    expect(hostEdit.scheduledAtChanged).toBe(true);

    await cancelSession(host, session.id);

    await expect(updateSession(host, session.id, { title: "again" })).rejects.toMatchObject({
      code: "SESSION_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("refuses a stale edit that races a concurrent cancellation", async () => {
    const session = await createSession(host, scheduleInput());
    const repository = getMemorySessionRepository();
    const snapshot = await repository.getSessionById(session.id);

    // The edit reads the still-`scheduled` snapshot; a cancellation lands before it writes, so the
    // compare-and-set matches no row and the edit must not resurrect the cancelled session.
    vi.spyOn(repository, "getSessionById").mockResolvedValueOnce(snapshot);

    const now = new Date().toISOString();
    await repository.updateSession({ ...snapshot!, status: "cancelled", cancelledAt: now, updatedAt: now });

    await expect(updateSession(host, session.id, { title: "Stale edit" })).rejects.toMatchObject({
      code: "SESSION_VALIDATION_FAILED",
      status: 400,
    });

    const stored = await repository.getSessionById(session.id);

    expect(stored?.status).toBe("cancelled");
    expect(stored?.title).toBe("Reading the Lothal record");
  });

  it("rejects an unknown session id on read, edit and cancel", async () => {
    await expect(getSessionDetail(learner, "missing")).rejects.toBeInstanceOf(SessionError);
    await expect(updateSession(host, "missing", { title: "x" })).rejects.toMatchObject({
      code: "SESSION_NOT_FOUND",
      status: 404,
    });
    await expect(cancelSession(host, "missing")).rejects.toMatchObject({
      code: "SESSION_NOT_FOUND",
      status: 404,
    });
  });

  it("cancels only for the host or an admin, and is idempotent", async () => {
    const session = await createSession(host, scheduleInput());

    await expect(cancelSession(other, session.id)).rejects.toMatchObject({
      code: "SESSION_FORBIDDEN",
      status: 403,
    });

    const cancelled = await cancelSession(admin, session.id);

    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelledAt).toBeTruthy();

    const again = await cancelSession(host, session.id);

    expect(again.cancelledAt).toBe(cancelled.cancelledAt);
  });

  it("sets an idempotent RSVP per (sessionId, memberId) and rejects a cancelled session", async () => {
    const session = await createSession(host, scheduleInput());

    const going = await setRsvp(learner, session.id, { status: "going" });

    expect(going.status).toBe("going");
    expect(going.memberId).toBe("u-learner");

    const flipped = await setRsvp(learner, session.id, { status: "not_going" });

    expect(flipped.id).toBe(going.id);
    expect(flipped.status).toBe("not_going");

    const rows = await getMemorySessionRepository().listRsvpsBySessionId(session.id);

    expect(rows).toHaveLength(1);

    await cancelSession(host, session.id);

    await expect(setRsvp(learner, session.id, { status: "going" })).rejects.toMatchObject({
      code: "SESSION_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("enqueues a confirmation whose dedupe key names the member, so each member is confirmed once", async () => {
    const session = await createSession(host, scheduleInput());
    const repository = getMemorySessionRepository();
    const upsertSpy = vi.spyOn(repository, "upsertRsvp");

    await setRsvp(learner, session.id, { status: "going" });
    await setRsvp(other, session.id, { status: "going" });

    const firstEvent = upsertSpy.mock.calls[0][1];
    const secondEvent = upsertSpy.mock.calls[1][1];

    expect(firstEvent).toMatchObject({
      type: "session.confirmed",
      payload: { sessionId: session.id, memberId: "u-learner" },
      dedupeKey: `session_confirmed:${session.id}:u-learner`,
    });
    expect(secondEvent).toMatchObject({
      type: "session.confirmed",
      payload: { sessionId: session.id, memberId: "u-other" },
      dedupeKey: `session_confirmed:${session.id}:u-other`,
    });
    // Distinct members therefore produce distinct keys; the second member is never suppressed.
    expect(firstEvent?.dedupeKey).not.toBe(secondEvent?.dedupeKey);

    // A `not_going` RSVP never enqueues a confirmation.
    upsertSpy.mockClear();

    await setRsvp(learner, session.id, { status: "not_going" });

    expect(upsertSpy.mock.calls[0][1]).toBeUndefined();
  });

  it("derives the going count and the caller's own RSVP, never another member's identity", async () => {
    const session = await createSession(host, scheduleInput());

    await setRsvp(learner, session.id, { status: "going" });
    await setRsvp(other, session.id, { status: "not_going" });

    const detail = await getSessionDetail(learner, session.id);

    expect(detail.goingCount).toBe(1);
    expect(detail.callerRsvp).toBe("going");

    const anonymous = await getSessionDetail(
      { id: "u-anon", roles: [], claims: memberClaims("u-anon", []) },
      session.id,
    );

    expect(anonymous.goingCount).toBe(1);
    expect(anonymous.callerRsvp).toBeUndefined();

    const goingRows = await listGoingRsvpsBySessionId(session.id);

    expect(goingRows).toHaveLength(1);
    expect(goingRows[0].memberId).toBe("u-learner");
  });
});

describe("sessions memory store", () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
  });

  it("lists sessions soonest first, tie-broken by id, with each going count", async () => {
    const repository = getMemorySessionRepository();

    await repository.createSession({
      id: "b",
      hostId: "u-host",
      researchItemId: "item-1",
      title: "Second",
      description: "",
      scheduledAt: LATER,
      durationMinutes: 60,
      location: "online",
      status: "scheduled",
      createdAt: FUTURE,
      updatedAt: FUTURE,
    });
    await repository.createSession({
      id: "a",
      hostId: "u-host",
      researchItemId: "item-1",
      title: "First",
      description: "",
      scheduledAt: FUTURE,
      durationMinutes: 60,
      location: "online",
      status: "scheduled",
      createdAt: FUTURE,
      updatedAt: FUTURE,
    });

    await repository.upsertRsvp({
      id: "r1",
      sessionId: "a",
      memberId: "u-learner",
      status: "going",
      createdAt: FUTURE,
      updatedAt: FUTURE,
    });
    await repository.upsertRsvp({
      id: "r2",
      sessionId: "a",
      memberId: "u-other",
      status: "not_going",
      createdAt: FUTURE,
      updatedAt: FUTURE,
    });

    const listed = await repository.listSessions({ limit: 20 });

    expect(listed.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(listed[0].goingCount).toBe(1);
    expect(listed[1].goingCount).toBe(0);

    const clamped = await repository.listSessions({ limit: 1 });

    expect(clamped.map((entry) => entry.id)).toEqual(["a"]);
  });

  it("keeps one RSVP row per member when the status flips", async () => {
    const repository = getMemorySessionRepository();
    const base = {
      sessionId: "s1",
      memberId: "u-learner",
      createdAt: FUTURE,
      updatedAt: FUTURE,
    };

    const first = await repository.upsertRsvp({ ...base, id: "r1", status: "going" });
    const second = await repository.upsertRsvp({ ...base, id: "r2", status: "not_going" });

    expect(second.id).toBe(first.id);

    const rows = await repository.listRsvpsBySessionId("s1");

    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("not_going");
  });
});
