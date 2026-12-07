import { runOutboxHandlerBestEffort } from "@/app/outbox/dispatch-sync";
import { isOutboxEnabled } from "@/app/outbox/relay-config";
import type { Announcement, AnnouncementActor } from "@/src/modules/communications/domain/announcement-types";

/**
 * Composition-root helper: the communications producer's **memory-mode fallback**.
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()`), the announcement repository
 * already appended the `communications.announcement_published` event inside the status write's
 * transaction and the relay delivers, so this helper is a no-op (`transactional-outbox-design.md`
 * §5, §8). It matters only in memory-mode development and tests, where there is no transaction to
 * join: it dispatches the very same handler synchronously, and swallows a failure so a best-effort
 * notification never fails the publish it reports on (`broadcast-center-slice.md` §6, §12).
 *
 * The handler body, copy, dedupe key, and recipient fan-out live in exactly one place
 * (`app/outbox/handlers.ts`), so the durable and in-memory paths cannot drift.
 */
export async function broadcastAnnouncement(
  actor: AnnouncementActor,
  announcement: Announcement,
): Promise<void> {
  if (announcement.status !== "published") {
    return;
  }

  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("communications.announcement_published", {
    announcementId: announcement.id,
    actorId: actor.id,
  });
}
