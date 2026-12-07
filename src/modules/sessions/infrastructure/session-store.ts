import type {
  JournalClubSession,
  SessionRepository,
  SessionRsvp,
  SessionStore,
  SessionSummary,
} from "@/src/modules/sessions/domain/session-types";

declare global {
  var __okkhorSessionStore: SessionStore | undefined;
  var __okkhorMemorySessionRepository: SessionRepository | undefined;
}

function createStore(): SessionStore {
  return {
    sessions: new Map(),
    rsvps: new Map(),
  };
}

/** Orders sessions by `scheduledAt` ascending, then `id` ascending (the list order). */
function compareSessionsByScheduledAtAsc(left: JournalClubSession, right: JournalClubSession): number {
  if (left.scheduledAt !== right.scheduledAt) {
    return left.scheduledAt < right.scheduledAt ? -1 : 1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
}

/** Counts the `going` RSVPs for a session — never stored, always derived from the RSVP rows. */
function countGoing(rsvps: Map<string, SessionRsvp>, sessionId: string): number {
  let count = 0;

  for (const rsvp of rsvps.values()) {
    if (rsvp.sessionId === sessionId && rsvp.status === "going") {
      count += 1;
    }
  }

  return count;
}

function createMemorySessionRepository(): SessionRepository {
  function findRsvp(sessionId: string, memberId: string): SessionRsvp | undefined {
    for (const rsvp of getSessionStore().rsvps.values()) {
      if (rsvp.sessionId === sessionId && rsvp.memberId === memberId) {
        return rsvp;
      }
    }

    return undefined;
  }

  return {
    async createSession(session) {
      getSessionStore().sessions.set(session.id, session);
    },
    async updateSession(session) {
      const store = getSessionStore();
      const current = store.sessions.get(session.id);

      // Mirror the Postgres compare-and-set: only a row still in `scheduled` may be edited or
      // cancelled, so a stale edit cannot resurrect a concurrently-cancelled session.
      if (!current || current.status !== "scheduled") {
        return false;
      }

      store.sessions.set(session.id, session);

      return true;
    },
    async listSessions({ limit }): Promise<SessionSummary[]> {
      const store = getSessionStore();

      return Array.from(store.sessions.values())
        .sort(compareSessionsByScheduledAtAsc)
        .slice(0, limit)
        .map((session) => ({ ...session, goingCount: countGoing(store.rsvps, session.id) }));
    },
    async getSessionById(id) {
      return getSessionStore().sessions.get(id);
    },
    async getRsvpBySessionAndMember(sessionId, memberId) {
      return findRsvp(sessionId, memberId);
    },
    async upsertRsvp(rsvp) {
      const existing = findRsvp(rsvp.sessionId, rsvp.memberId);
      const stored: SessionRsvp = existing
        ? { ...existing, status: rsvp.status, updatedAt: rsvp.updatedAt }
        : rsvp;

      getSessionStore().rsvps.set(stored.id, stored);

      return stored;
    },
    async listRsvpsBySessionId(sessionId) {
      return Array.from(getSessionStore().rsvps.values()).filter((rsvp) => rsvp.sessionId === sessionId);
    },
  };
}

export function getSessionStore(): SessionStore {
  if (!globalThis.__okkhorSessionStore) {
    globalThis.__okkhorSessionStore = createStore();
  }

  return globalThis.__okkhorSessionStore;
}

export function getMemorySessionRepository(): SessionRepository {
  if (!globalThis.__okkhorMemorySessionRepository) {
    globalThis.__okkhorMemorySessionRepository = createMemorySessionRepository();
  }

  return globalThis.__okkhorMemorySessionRepository;
}

export function resetSessionStoreForTesting() {
  globalThis.__okkhorSessionStore = createStore();
  globalThis.__okkhorMemorySessionRepository = createMemorySessionRepository();
}
