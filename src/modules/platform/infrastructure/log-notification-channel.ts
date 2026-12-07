import type { NotificationChannel, NotificationMessage } from "@/src/modules/platform/domain/notification-types";

declare global {
  var __okkhorLastNotificationMessage: NotificationMessage | undefined;
  var __okkhorNotificationMessages: NotificationMessage[] | undefined;
}

/**
 * The development/test channel. It does not call a gateway; it records the last message on
 * `globalThis` so unit and integration tests can assert delivery without a network call, and it
 * logs the message. This is the only channel that surfaces a reset code, and only outside
 * production (`password-reset-delivery-slice.md` §6, §9).
 */
export function createLogNotificationChannel(): NotificationChannel {
  return {
    kind: "log",
    async send(message) {
      globalThis.__okkhorLastNotificationMessage = message;
      (globalThis.__okkhorNotificationMessages ??= []).push(message);
      const recipient = message.destination.email ?? message.destination.phoneNumber ?? "(unknown)";
      console.info(`[notification:log] ${recipient} :: ${message.body}`);
    },
  };
}

let channel: NotificationChannel | undefined;

export function getLogNotificationChannel(): NotificationChannel {
  channel ??= createLogNotificationChannel();

  return channel;
}

/** The most recent message the `log` channel recorded, or `undefined`. Test-only. */
export function getLastNotificationMessageForTesting(): NotificationMessage | undefined {
  return globalThis.__okkhorLastNotificationMessage;
}

/** Every message the `log` channel recorded in the current test, in delivery order. Test-only. */
export function getNotificationMessagesForTesting(): NotificationMessage[] {
  return globalThis.__okkhorNotificationMessages ?? [];
}

export function resetLogNotificationChannelForTesting() {
  channel = undefined;
  globalThis.__okkhorLastNotificationMessage = undefined;
  globalThis.__okkhorNotificationMessages = undefined;
}
