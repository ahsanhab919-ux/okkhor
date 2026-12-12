import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canHostSession, canManageSessions } from "@/src/modules/sessions/domain/session-authorization";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import {
  createSessionSchema,
  listSessionsSchema,
  setRsvpSchema,
  updateSessionSchema,
} from "@/src/modules/sessions/domain/session-schemas";
import type {
  CreateSessionInput,
  JournalClubSession,
  SessionActor,
  SessionDetail,
  SessionRsvp,
  SessionSummary,
  SetRsvpInput,
  UpdateSessionInput,
} from "@/src/modules/sessions/domain/session-types";
import { getSessionRepository } from "@/src/modules/sessions/infrastructure/session-repository";

/** The session length used when a schedule omits `durationMinutes`. */
export const DEFAULT_SESSION_DURATION_MINUTES = 60;

function parseSessionSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Sessions request failed validation.";
      throw new SessionError(detail, "SESSION_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/** A session must be scheduled for a future instant; the parseable check lives in the schema. */
function assertFutureScheduledAt(scheduledAt: string) {
  if (Date.parse(scheduledAt) <= Date.now()) {
    throw new SessionError("The scheduled time must be in the future.", "SESSION_VALIDATION_FAILED", 400);
  }
}

function assertCanHost(actor: SessionActor) {
  if (!canHostSession(actor.claims)) {
    throw new SessionError(
      "You do not have permission to schedule a journal-club session.",
      "SESSION_FORBIDDEN",
      403,
    );
  }
}

/**
 * Only the session's host or a community manager may edit or cancel it — the raw
 * `roles.includes("admin")` this helper used to carry is now the `canManageSessions` predicate, so
 * the rule holds for every caller and not only the route (`journal-club-sessions-slice.md` §7).
 */
function assertCanManage(actor: SessionActor, session: JournalClubSession) {
  if (session.hostId !== actor.id && !canManageSessions(actor.claims)) {
    throw new SessionError(
      "Only the host or a community manager can change this session.",
      "SESSION_FORBIDDEN",
      403,
    );
  }
}

/**
 * Schedules a session for the acting host. A `learner` is rejected with `SESSION_FORBIDDEN` (403)
 * and a past `scheduledAt` with `SESSION_VALIDATION_FAILED` (400). The published-item check is a
 * composition-root concern and runs before this (`journal-club-sessions-slice.md` §6.3, §7).
 */
export async function createSession(actor: SessionActor, input: CreateSessionInput): Promise<JournalClubSession> {
  assertCanHost(actor);

  const parsed = parseSessionSchema(createSessionSchema, input);

  assertFutureScheduledAt(parsed.scheduledAt);

  const now = new Date().toISOString();
  const session: JournalClubSession = {
    id: randomUUID(),
    hostId: actor.id,
    researchItemId: parsed.researchItemId,
    title: parsed.title,
    description: parsed.description ?? "",
    scheduledAt: parsed.scheduledAt,
    durationMinutes: parsed.durationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES,
    location: parsed.location,
    status: "scheduled",
    createdAt: now,
    updatedAt: now,
  };

  await getSessionRepository().createSession(session);

  return session;
}

/** The session summaries, soonest first, each with its derived `goingCount`. */
export async function listSessions(input: { limit?: number } = {}): Promise<SessionSummary[]> {
  const { limit } = parseSessionSchema(listSessionsSchema, input);

  return getSessionRepository().listSessions({ limit });
}

/**
 * One session with its derived `goingCount` and the caller's own RSVP, when they have set one. The
 * read returns a count and the caller's own status only — never another member's identity
 * (`journal-club-sessions-slice.md` §7, §12).
 */
export async function getSessionDetail(actor: SessionActor, id: string): Promise<SessionDetail> {
  const repository = getSessionRepository();
  const session = await repository.getSessionById(id);

  if (!session) {
    throw new SessionError("Session was not found.", "SESSION_NOT_FOUND", 404);
  }

  const rsvps = await repository.listRsvpsBySessionId(id);
  const goingCount = rsvps.filter((rsvp) => rsvp.status === "going").length;
  const callerRsvp = await repository.getRsvpBySessionAndMember(id, actor.id);

  return { ...session, goingCount, callerRsvp: callerRsvp?.status };
}

export type UpdateSessionResult = {
  session: JournalClubSession;
  /** `true` when the edit moved `scheduledAt` — the only field whose change notifies registrants. */
  scheduledAtChanged: boolean;
};

/**
 * Edits a session's mutable fields. A non-host non-admin is rejected with `SESSION_FORBIDDEN`
 * (403), editing a cancelled session with `SESSION_VALIDATION_FAILED` (400), and a past
 * `scheduledAt` with `SESSION_VALIDATION_FAILED` (400). Returns whether `scheduledAt` changed so
 * the route can decide whether to notify the going registrants (`journal-club-sessions-slice.md`
 * §6.4, §6.7).
 */
export async function updateSession(
  actor: SessionActor,
  id: string,
  input: UpdateSessionInput,
): Promise<UpdateSessionResult> {
  const repository = getSessionRepository();
  const existing = await repository.getSessionById(id);

  if (!existing) {
    throw new SessionError("Session was not found.", "SESSION_NOT_FOUND", 404);
  }

  assertCanManage(actor, existing);

  if (existing.status === "cancelled") {
    throw new SessionError(
      "This session was cancelled and can no longer be edited.",
      "SESSION_VALIDATION_FAILED",
      400,
    );
  }

  const parsed = parseSessionSchema(updateSessionSchema, input);

  if (parsed.scheduledAt) {
    assertFutureScheduledAt(parsed.scheduledAt);
  }

  const scheduledAt = parsed.scheduledAt ?? existing.scheduledAt;
  const updated: JournalClubSession = {
    ...existing,
    title: parsed.title ?? existing.title,
    description: parsed.description ?? existing.description,
    scheduledAt,
    durationMinutes: parsed.durationMinutes ?? existing.durationMinutes,
    location: parsed.location ?? existing.location,
    updatedAt: new Date().toISOString(),
  };

  const scheduledAtChanged = scheduledAt !== existing.scheduledAt;

  // Only a moved `scheduledAt` notifies; the event commits with the update so a lost notification
  // can never outlive a rolled-back edit (`transactional-outbox-design.md` §8). The write is a
  // compare-and-set, so an edit that races a cancellation matches no row and resolves `false`.
  const applied = await repository.updateSession(
    updated,
    scheduledAtChanged
      ? {
          type: "session.updated",
          payload: { sessionId: updated.id, actorId: actor.id, scheduledAt: updated.scheduledAt },
          dedupeKey: `session_updated:${updated.id}:${updated.scheduledAt}`,
        }
      : undefined,
  );

  if (!applied) {
    // The session was cancelled between the read and the write; refuse the stale edit rather than
    // resurrect the cancelled session.
    throw new SessionError(
      "This session was cancelled and can no longer be edited.",
      "SESSION_VALIDATION_FAILED",
      400,
    );
  }

  return { session: updated, scheduledAtChanged };
}

/**
 * Cancels a session. A non-host non-admin is rejected with `SESSION_FORBIDDEN` (403) and an unknown
 * id with `SESSION_NOT_FOUND` (404). Idempotent — cancelling an already-cancelled session returns it
 * unchanged without a second write (`journal-club-sessions-slice.md` §6.5).
 */
export async function cancelSession(actor: SessionActor, id: string): Promise<JournalClubSession> {
  const repository = getSessionRepository();
  const existing = await repository.getSessionById(id);

  if (!existing) {
    throw new SessionError("Session was not found.", "SESSION_NOT_FOUND", 404);
  }

  assertCanManage(actor, existing);

  if (existing.status === "cancelled") {
    return existing;
  }

  const now = new Date().toISOString();
  const updated: JournalClubSession = {
    ...existing,
    status: "cancelled",
    cancelledAt: now,
    updatedAt: now,
  };

  const applied = await repository.updateSession(updated, {
    type: "session.cancelled",
    payload: { sessionId: updated.id, actorId: actor.id },
    dedupeKey: `session_cancelled:${updated.id}`,
  });

  if (!applied) {
    // A concurrent cancel already wrote the `cancelled` row (the compare-and-set matched nothing, so
    // no second event was appended). Treat it as the idempotent repeat and return the stored row.
    return (await repository.getSessionById(id)) ?? updated;
  }

  return updated;
}

/**
 * Sets the caller's own RSVP for a session: one row per `(sessionId, memberId)`, so a repeat or an
 * opposite choice updates the same row (`journal-club-sessions-slice.md` §5, §9). An unknown
 * `status` or an RSVP to a cancelled session is `SESSION_VALIDATION_FAILED` (400), and an unknown
 * session is `SESSION_NOT_FOUND` (404).
 */
export async function setRsvp(actor: SessionActor, sessionId: string, input: SetRsvpInput): Promise<SessionRsvp> {
  const parsed = parseSessionSchema(setRsvpSchema, input);
  const repository = getSessionRepository();
  const session = await repository.getSessionById(sessionId);

  if (!session) {
    throw new SessionError("Session was not found.", "SESSION_NOT_FOUND", 404);
  }

  if (session.status === "cancelled") {
    throw new SessionError(
      "This session was cancelled and no longer accepts RSVPs.",
      "SESSION_VALIDATION_FAILED",
      400,
    );
  }

  const now = new Date().toISOString();

  // The confirmation fires only when the member lands on `going`; the event commits with the RSVP
  // so a duplicate enqueue is suppressed by the `session_confirmed:<sessionId>:<memberId>` dedupe
  // key (`transactional-outbox-design.md` §8). The member id is part of the key so each member who
  // RSVPs `going` gets exactly one confirmation, while a re-RSVP from the same member stays a no-op.
  return repository.upsertRsvp(
    {
      id: randomUUID(),
      sessionId,
      memberId: actor.id,
      status: parsed.status,
      createdAt: now,
      updatedAt: now,
    },
    parsed.status === "going"
      ? {
          type: "session.confirmed",
          payload: { sessionId, memberId: actor.id },
          dedupeKey: `session_confirmed:${sessionId}:${actor.id}`,
        }
      : undefined,
  );
}

/** The members who are `going` to a session — the change/cancellation recipients. */
export async function listGoingRsvpsBySessionId(sessionId: string): Promise<SessionRsvp[]> {
  const rsvps = await getSessionRepository().listRsvpsBySessionId(sessionId);

  return rsvps.filter((rsvp) => rsvp.status === "going");
}
