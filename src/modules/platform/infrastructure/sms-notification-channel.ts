import type { NotificationChannel } from "@/src/modules/platform/domain/notification-types";
import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";

function buildRequestBody(message: { destination: { phoneNumber?: string }; body: string }) {
  const sender = process.env.NOTIFICATION_SMS_SENDER;

  return {
    to: message.destination.phoneNumber,
    ...(sender ? { sender } : {}),
    body: message.body,
  };
}

/**
 * The SMS channel: it POSTs a small JSON body to the configured HTTPS gateway as a resilience
 * command (`withResilience` owns the timeout, breaker, and bulkhead), mirroring
 * `gemini-summary-provider.ts` (no vendor SDK, no new dependency). A missing URL, a rejected
 * request, or a timeout throws — the caller isolates and logs the failure
 * (`password-reset-delivery-slice.md` §9).
 */
export function createSmsNotificationChannel(): NotificationChannel {
  return {
    kind: "sms",
    async send(message) {
      if (!message.destination.phoneNumber) {
        return;
      }

      const url = process.env.NOTIFICATION_SMS_WEBHOOK_URL;

      if (!url) {
        throw new Error("SMS notifications are not configured: set NOTIFICATION_SMS_WEBHOOK_URL.");
      }

      const apiKey = process.env.NOTIFICATION_SMS_API_KEY;

      const outcome = await withResilience(DEPENDENCY_POLICIES.sms, async (signal) => {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          },
          signal,
          body: JSON.stringify(buildRequestBody(message)),
        });

        if (!response.ok) {
          throw new DependencyRejected(`The SMS gateway rejected the request (${response.status}).`);
        }
      });

      if (!outcome.ok) {
        throw new Error(
          outcome.reason === "timeout"
            ? "The SMS gateway timed out."
            : (outcome.detail ?? "The SMS gateway could not be reached."),
        );
      }
    },
  };
}

let channel: NotificationChannel | undefined;

export function getSmsNotificationChannel(): NotificationChannel {
  channel ??= createSmsNotificationChannel();

  return channel;
}

export function resetSmsNotificationChannelForTesting() {
  channel = undefined;
}
