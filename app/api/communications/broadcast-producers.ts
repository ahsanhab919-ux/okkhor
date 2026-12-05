import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import type {
  Announcement,
  AnnouncementActor,
  AnnouncementSegment,
} from "@/src/modules/communications/domain/announcement-types";
import {
  listMemberRecipients,
  listScholarRecipients,
  type BroadcastRecipient,
} from "@/src/modules/identity/application/auth-service";
import { createNotification } from "@/src/modules/notifications/application/notification-service";

/**
 * Composition-root helper: joins `communications`, `identity`, and `notifications` without any of
 * them importing another. The publish route calls this **after** the announcement write has
 * committed; every failure is logged and swallowed so a delivery can never fail the publish, and the
 * `announcement:<id>` dedupe key makes a re-publish idempotent (`broadcast-center-slice.md` §6, §8).
 * Each recipient's delivery is gated on their own `MemberPreferences` through
 * `resolveNotificationDelivery` (`notification-preferences-slice.md` §8).
 */

/** The recipients a segment resolves to — every member, or every member holding the `scholar` role. */
async function recipientsForSegment(
  actor: AnnouncementActor,
  segment: AnnouncementSegment,
): Promise<BroadcastRecipient[]> {
  return segment === "scholars" ? listScholarRecipients(actor) : listMemberRecipients(actor);
}

/**
 * Delivers one `announcement` notification per recipient of the announcement's segment. A no-op
 * unless the announcement is `published`, and best-effort throughout: the recipient lookup and each
 * send are isolated so a single failure never stops the others or the response
 * (`broadcast-center-slice.md` §6, §12).
 */
export async function broadcastAnnouncement(
  actor: AnnouncementActor,
  announcement: Announcement,
): Promise<void> {
  if (announcement.status !== "published") {
    return;
  }

  let recipients: BroadcastRecipient[];

  try {
    recipients = await recipientsForSegment(actor, announcement.segment);
  } catch (error) {
    console.error("[notification] Failed to resolve the announcement's recipients.", error);
    return;
  }

  await Promise.all(
    recipients.map(async (recipient) => {
      try {
        const delivery = await resolveNotificationDelivery(recipient.id, "announcement", recipient.destination);

        if (!delivery.deliver) {
          return;
        }

        await createNotification({
          recipientId: recipient.id,
          type: "announcement",
          title: announcement.title,
          body: announcement.body,
          href: "/notifications",
          dedupeKey: `announcement:${announcement.id}`,
          destination: delivery.destination,
        });
      } catch (error) {
        console.error("[notification] Failed to create an announcement notification.", error);
      }
    }),
  );
}
