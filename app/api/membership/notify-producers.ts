import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { runOutboxHandlerBestEffort } from "@/app/outbox/dispatch-sync";
import { isOutboxEnabled } from "@/app/outbox/relay-config";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import type {
  NotificationParams,
  NotificationType,
} from "@/src/modules/notifications/domain/notification-types";

/**
 * Composition-root membership producers: joins `membership` and `notifications` without either
 * module importing the other.
 *
 * **Activation** (`notifyMembershipActivated`) is now the outbox's memory-mode fallback: the
 * producing repository appends a `membership.activated` event inside the activation transaction and
 * the relay delivers, so this helper is a no-op when the durable outbox is the path
 * (`transactional-outbox-design.md` §5, §8). It matters only in memory-mode development and tests.
 *
 * **Expiry reminders** (`notifyMembershipExpiring` / `deliverMembershipExpiryReminders`) are
 * scheduler-generated and deliberately unchanged (`transactional-outbox-design.md` D6): there is no
 * domain row to be atomic with, and they are already idempotent per `(recipient, accessEndsAt)`.
 *
 * Every producer gates on the recipient's `notifyMembership` preference (a discretionary category)
 * and swallows every failure so a membership notice can never fail the payment or the sweep it
 * reports on (`account-identity-hub-design.md` §5.2, §5.4, `D9`).
 */

/** Days before access ends that a member is reminded (`account-identity-hub-design.md` §5.4). */
export const EXPIRY_REMINDER_DAYS = 3;

async function deliver(
  recipientId: string,
  input: {
    type: NotificationType;
    title: string;
    body: string;
    href: string;
    dedupeKey: string;
    params?: NotificationParams;
  },
): Promise<void> {
  try {
    const destination = await getNotificationDestinationById(recipientId);
    const delivery = await resolveNotificationDelivery(recipientId, input.type, destination);

    if (!delivery.deliver) {
      return;
    }

    await createNotification({
      recipientId,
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
 * The activation notice's **memory-mode fallback**. A no-op when the durable outbox is the delivery
 * path (the repository already appended the event inside the activation transaction); otherwise it
 * dispatches the shared `membership.activated` handler in-process, best-effort.
 */
export async function notifyMembershipActivated(
  recipientId: string,
  input: { planCode?: string; planLabel: string; accessEndsAt?: string },
): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("membership.activated", {
    userId: recipientId,
    planLabel: input.planLabel,
    accessEndsAt: input.accessEndsAt,
    planCode: input.planCode,
  });
}

export async function notifyMembershipExpiring(
  recipientId: string,
  input: { accessEndsAt: string },
): Promise<void> {
  await deliver(recipientId, {
    type: "membership_expiring",
    title: "Your membership is expiring soon",
    body: `Your archive access ends on ${input.accessEndsAt}. Renew to keep watching without interruption.`,
    href: "/account/plan",
    dedupeKey: `membership_expiring:${recipientId}:${input.accessEndsAt}`,
    params: { accessEndsAt: input.accessEndsAt.slice(0, 10) },
  });
}

/** The expiring-membership sweep — idempotent per `(recipient, accessEndsAt)`. */
export async function deliverMembershipExpiryReminders(now: Date): Promise<{ notified: number }> {
  const expiring = await getMembershipRepository().listExpiringMemberships(EXPIRY_REMINDER_DAYS, now);

  for (const membership of expiring) {
    await notifyMembershipExpiring(membership.userId, { accessEndsAt: membership.accessEndsAt });
  }

  return { notified: expiring.length };
}
