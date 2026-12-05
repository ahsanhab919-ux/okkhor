import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import type {
  NotificationParams,
  NotificationType,
} from "@/src/modules/notifications/domain/notification-types";
import { listGoingRsvpsBySessionId } from "@/src/modules/sessions/application/session-service";
import type { JournalClubSession } from "@/src/modules/sessions/domain/session-types";

/**
 * Composition-root helper: joins `sessions` and `notifications` without either module importing the
 * other. The producer routes call these **after** the session/RSVP write has committed; every
 * failure is logged and swallowed so a notification can never fail the action it reports on
 * (`journal-club-sessions-slice.md` §7, §8). Delivery is gated on the recipient's
 * `MemberPreferences` through `resolveNotificationDelivery` (`notification-preferences-slice.md` §8).
 */

type DeliverInput = {
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
  /** The values the render layer interpolates into the localized copy; omitted when copy is static. */
  params?: NotificationParams;
};

/** Persists one notification and attempts delivery, swallowing any failure. */
async function deliver(input: DeliverInput): Promise<void> {
  try {
    const destination = await getNotificationDestinationById(input.recipientId);
    const delivery = await resolveNotificationDelivery(input.recipientId, input.type, destination);

    if (!delivery.deliver) {
      return;
    }

    await createNotification({
      recipientId: input.recipientId,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href,
      dedupeKey: input.dedupeKey,
      params: input.params,
      destination: delivery.destination,
    });
  } catch (error) {
    console.error(`[notification] Failed to create a ${input.type} notification.`, error);
  }
}

/**
 * Delivers a notification to `recipientId`, self-suppressing when the acting member is also the
 * recipient (a host who RSVP'd going is never messaged about their own change or cancellation).
 */
async function notify(actorId: string, input: DeliverInput): Promise<void> {
  if (actorId === input.recipientId) {
    return;
  }

  await deliver(input);
}

/**
 * Confirms a member's own RSVP. The recipient **is** the acting member, so this deliberately does
 * not self-suppress — it is a self-confirmation, not a host messaging themselves. At most one row is
 * created per session (the `session_confirmed:<sessionId>` dedupe key), so a re-RSVP going neither
 * re-notifies nor re-sends (`journal-club-sessions-slice.md` §6.6, §6.7).
 */
export async function notifySessionConfirmed(memberId: string, sessionId: string): Promise<void> {
  await deliver({
    recipientId: memberId,
    type: "session_confirmed",
    title: "You're registered",
    body: "Your RSVP is confirmed. Open the session to see the time and join details.",
    href: `/sessions/${sessionId}`,
    dedupeKey: `session_confirmed:${sessionId}`,
  });
}

/**
 * Tells every going registrant that a session was rescheduled. The dedupe key includes the new time,
 * so a repeat edit to the same `scheduledAt` creates no second notice, and a change to any other
 * field calls nothing. Best-effort: it runs after the edit commits and a failure is swallowed
 * (`journal-club-sessions-slice.md` §6.4, §6.7).
 */
export async function notifySessionUpdated(actorId: string, session: JournalClubSession): Promise<void> {
  try {
    const going = await listGoingRsvpsBySessionId(session.id);

    await Promise.all(
      going.map((rsvp) =>
        notify(actorId, {
          recipientId: rsvp.memberId,
          type: "session_updated",
          title: "A journal-club session was rescheduled",
          body: `The session "${session.title}" is now scheduled for ${session.scheduledAt}.`,
          href: `/sessions/${session.id}`,
          dedupeKey: `session_updated:${session.id}:${session.scheduledAt}`,
          params: { title: session.title, scheduledAt: session.scheduledAt },
        }),
      ),
    );
  } catch (error) {
    console.error("[notification] Failed to create session_updated notifications.", error);
  }
}

/**
 * Tells every going registrant that a session was cancelled. The `session_cancelled:<sessionId>`
 * dedupe key makes a repeat cancel notify no one twice. Best-effort as above
 * (`journal-club-sessions-slice.md` §6.5, §6.7).
 */
export async function notifySessionCancelled(actorId: string, session: JournalClubSession): Promise<void> {
  try {
    const going = await listGoingRsvpsBySessionId(session.id);

    await Promise.all(
      going.map((rsvp) =>
        notify(actorId, {
          recipientId: rsvp.memberId,
          type: "session_cancelled",
          title: "A journal-club session was cancelled",
          body: `The session "${session.title}" was cancelled by its host.`,
          href: `/sessions/${session.id}`,
          dedupeKey: `session_cancelled:${session.id}`,
          params: { title: session.title },
        }),
      ),
    );
  } catch (error) {
    console.error("[notification] Failed to create session_cancelled notifications.", error);
  }
}
