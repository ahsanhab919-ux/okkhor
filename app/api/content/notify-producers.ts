import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import { createNotification } from "@/src/modules/notifications/application/notification-service";

/**
 * Composition-root helper: joins `content` and `notifications` without either module importing the
 * other. The review route calls this **after** the decision has committed; every failure is logged
 * and swallowed so a notification can never fail the decision it reports on, and a reviewer is never
 * messaged about their own decision (`notifications-slice.md` §7, §8). Delivery is gated on the
 * recipient's `MemberPreferences` through `resolveNotificationDelivery`
 * (`notification-preferences-slice.md` §8).
 */

/**
 * Notifies the author that their submission was decided. Only a `published` (approved) or
 * `changes_requested` decision notifies; the notification carries the outcome and a link to the
 * author's own workspace — never the review note, the reviewer's identity, or the item's content.
 * Keyed on the **decision** (`content_<outcome>:<itemId>:<reviewedAt>`) so a retried identical
 * decision is a no-op while a later decision on the same resubmitted item notifies again.
 */
export async function notifyContentReviewDecision(actorId: string, item: ResearchItem): Promise<void> {
  const isPublished = item.status === "published";
  const isChangesRequested = item.status === "changes_requested";

  if (!isPublished && !isChangesRequested) {
    return;
  }

  // An item with no recorded author has no one to notify.
  if (!item.authorId) {
    return;
  }

  // A member is never notified about their own decision (self-suppression).
  if (actorId === item.authorId) {
    return;
  }

  try {
    const destination = await getNotificationDestinationById(item.authorId);
    const delivery = await resolveNotificationDelivery(
      item.authorId,
      isPublished ? "content_approved" : "content_changes_requested",
      destination,
    );

    if (!delivery.deliver) {
      return;
    }

    await createNotification({
      recipientId: item.authorId,
      type: isPublished ? "content_approved" : "content_changes_requested",
      title: isPublished ? "Your submission was published" : "Changes were requested on your submission",
      body: isPublished
        ? "An editor approved and published your research submission. It now appears in the public archive."
        : "A reviewer requested changes to your research submission. Open it in the Studio to revise and resubmit.",
      href: isPublished ? `/content/${item.id}` : `/studio/${item.id}`,
      dedupeKey: `${isPublished ? "content_approved" : "content_changes_requested"}:${item.id}:${item.reviewedAt}`,
      destination: delivery.destination,
    });
  } catch (error) {
    console.error("[notification] Failed to create a content-review notification.", error);
  }
}
