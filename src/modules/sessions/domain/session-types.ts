import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";

export type SessionStatus = "scheduled" | "cancelled";

/**
 * A scheduled journal-club session. It stores a bare `researchItemId` (no foreign key) and its own
 * `title`/`description`; it never copies the research item's abstract, summary, or tags — the item's
 * title is resolved in the composition root at read time (`journal-club-sessions-slice.md` §5).
 */
export type JournalClubSession = {
  id: string;
  hostId: string;
  researchItemId: string;
  title: string;
  description: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string;
};

export type RsvpStatus = "going" | "not_going";

/**
 * A member's RSVP to a session. The `(sessionId, memberId)` pair is its identity, so a member has at
 * most one row per session and a re-RSVP updates that row (`journal-club-sessions-slice.md` §5, §9).
 */
export type SessionRsvp = {
  id: string;
  sessionId: string;
  memberId: string;
  status: RsvpStatus;
  createdAt: string;
  updatedAt: string;
};

/** A session plus its derived `goingCount` — the list shape. */
export type SessionSummary = JournalClubSession & {
  goingCount: number;
};

/** A session plus its derived `goingCount` and the caller's own RSVP, when they have set one. */
export type SessionDetail = JournalClubSession & {
  goingCount: number;
  callerRsvp?: RsvpStatus;
};

/**
 * The acting user, passed into sessions use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type SessionActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

export type CreateSessionInput = {
  researchItemId: string;
  title: string;
  description?: string;
  scheduledAt: string;
  durationMinutes?: number;
  location: string;
};

export type UpdateSessionInput = {
  title?: string;
  description?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  location?: string;
};

export type SetRsvpInput = {
  status: RsvpStatus;
};

export type ListSessionsOptions = {
  limit: number;
};

export type SessionRepository = {
  createSession(session: JournalClubSession): Promise<void>;
  /**
   * Persists the mutable columns of an existing session — `title`, `description`, `scheduledAt`,
   * `durationMinutes`, `location`, `status`, `cancelledAt`, and `updatedAt` — **only while the stored
   * row is still `scheduled`**. That predicate makes the write a compare-and-set: a concurrent
   * cancellation flips `status` to `cancelled`, so a stale edit matches no row, writes nothing, and
   * resolves `false` instead of resurrecting the cancelled session (the guard the `cancelSession`
   * write relies on too, since it only ever applies to a scheduled row). When `event` is given, the
   * update and the event commit together in one transaction (`transactional-outbox-design.md` §8); a
   * write that matched no row appends no event.
   */
  updateSession(session: JournalClubSession, event?: OutboxEventInput): Promise<boolean>;
  /** Session summaries, each with its `goingCount`; `scheduledAt` ascending then `id` ascending, truncated to `limit`. */
  listSessions(options: ListSessionsOptions): Promise<SessionSummary[]>;
  getSessionById(id: string): Promise<JournalClubSession | undefined>;
  getRsvpBySessionAndMember(sessionId: string, memberId: string): Promise<SessionRsvp | undefined>;
  /**
   * Inserts or updates the RSVP for `(sessionId, memberId)`; idempotent — there is never more than
   * one row per pair (the unique key in §9). Returns the RSVP that is stored afterwards. When
   * `event` is given, the upsert and the event commit together in one transaction
   * (`transactional-outbox-design.md` §8).
   */
  upsertRsvp(rsvp: SessionRsvp, event?: OutboxEventInput): Promise<SessionRsvp>;
  /** Every RSVP for a session; the service derives the going count and the recipients from it. */
  listRsvpsBySessionId(sessionId: string): Promise<SessionRsvp[]>;
};

export type SessionStore = {
  sessions: Map<string, JournalClubSession>;
  rsvps: Map<string, SessionRsvp>;
};
