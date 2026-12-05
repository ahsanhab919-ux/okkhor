import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import type {
  NotificationParams,
  NotificationType,
} from "@/src/modules/notifications/domain/notification-types";

/**
 * Composition-root security producers: account-security notices the member cannot mute (`D9`). Each
 * runs **after** its domain write commits, gates on the recipient's preferences (which never mute
 * `security`), and swallows every failure so a security notice can never fail the sign-in, password
 * change, or reset it reports on.
 */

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

/** A new device signed in. `dedupeKey` includes the device id so one notice is sent per device. */
export async function notifyNewDeviceSignIn(
  recipientId: string,
  input: { deviceId: string; deviceName: string },
): Promise<void> {
  await deliver(recipientId, {
    type: "security_new_device",
    title: "New sign-in to your account",
    body: `Your account was accessed from a new device (${input.deviceName}). If this was you, no action is needed; otherwise change your password now.`,
    href: "/account/security",
    dedupeKey: `security_new_device:${input.deviceId}`,
    params: { deviceName: input.deviceName },
  });
}

export async function notifyPasswordChanged(recipientId: string): Promise<void> {
  await deliver(recipientId, {
    type: "security_password_changed",
    title: "Your password was changed",
    body:
      "Your Okkhor password was changed and your other sessions were signed out. If this wasn't you, reset your password immediately.",
    href: "/account/security",
    dedupeKey: `security_password_changed:${recipientId}:${new Date().toISOString()}`,
  });
}

export async function notifyPasswordResetRequested(recipientId: string): Promise<void> {
  await deliver(recipientId, {
    type: "security_reset_requested",
    title: "Password reset requested",
    body: "A password reset was requested for your account. If this wasn't you, you can safely ignore this message.",
    href: "/account/security",
    dedupeKey: `security_reset_requested:${recipientId}:${new Date().toISOString()}`,
  });
}
