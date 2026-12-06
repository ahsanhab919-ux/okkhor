import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import type { NotificationType } from "@/src/modules/notifications/domain/notification-types";

/**
 * Composition-root helper: the one place a domain fact becomes a member notification. It joins
 * `identity` (the recipient's destination), `notification-preferences` (the per-type gate), and
 * `notifications` (persist-then-deliver) without any module importing another.
 *
 * It is the body shared by two callers (`transactional-outbox-design.md` §6):
 *
 * - the **outbox handlers** (`app/outbox/handlers.ts`), which let a throw propagate so the relay
 *   retries — except a schema miss, which is classified terminal;
 * - the **legacy producer helpers** (`app/api/community/notify-producers.ts`), used in memory mode,
 *   which wrap the call and swallow a failure so a best-effort notification never fails the action.
 *
 * It deliberately does **not** swallow: deciding whether a failure is fatal is the caller's job. A
 * member is never messaged about their own action (early return on `actorId === recipientId`).
 */
export type NotifyMemberInput = {
  /** The acting member — when they are also the recipient, the notification is suppressed. */
  actorId: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
};

export async function notifyMember(input: NotifyMemberInput): Promise<void> {
  if (input.actorId === input.recipientId) {
    return;
  }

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
    destination: delivery.destination,
  });
}
