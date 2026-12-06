import { runOutboxHandlerBestEffort } from "@/app/outbox/dispatch-sync";
import { isOutboxEnabled } from "@/app/outbox/relay-config";
import type { JournalClubSession } from "@/src/modules/sessions/domain/session-types";

/**
 * Composition-root helpers: the sessions producer's **memory-mode fallback**.
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()`), the session repository already
 * appended the `session.confirmed`/`session.updated`/`session.cancelled` event inside the write's
 * transaction and the relay delivers, so these helpers are no-ops
 * (`transactional-outbox-design.md` §5, §8). They matter only in memory-mode development and tests,
 * where there is no transaction to join: each dispatches the very same handler synchronously, and
 * swallows a failure so a best-effort notification never fails the action it reports on.
 *
 * The handler bodies, copy, and dedupe keys live in exactly one place (`app/outbox/handlers.ts`), so
 * the durable and in-memory paths cannot drift (`journal-club-sessions-slice.md` §7, §8).
 */

/**
 * Confirms a member's own RSVP. The recipient **is** the acting member, so this deliberately does
 * not self-suppress — it is a self-confirmation, not a host messaging themselves
 * (`journal-club-sessions-slice.md` §6.6, §6.7).
 */
export async function notifySessionConfirmed(memberId: string, sessionId: string): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("session.confirmed", { sessionId, memberId });
}

/**
 * Tells every going registrant that a session was rescheduled. Only a moved `scheduledAt` reaches
 * here; the dedupe key includes the new time, so a repeat edit to the same `scheduledAt` creates no
 * second notice (`journal-club-sessions-slice.md` §6.4, §6.7).
 */
export async function notifySessionUpdated(actorId: string, session: JournalClubSession): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("session.updated", {
    sessionId: session.id,
    actorId,
    scheduledAt: session.scheduledAt,
  });
}

/**
 * Tells every going registrant that a session was cancelled. The `session_cancelled:<sessionId>`
 * dedupe key makes a repeat cancel notify no one twice (`journal-club-sessions-slice.md` §6.5, §6.7).
 */
export async function notifySessionCancelled(actorId: string, session: JournalClubSession): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("session.cancelled", { sessionId: session.id, actorId });
}
