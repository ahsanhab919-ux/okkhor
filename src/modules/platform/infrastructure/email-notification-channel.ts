import type { NotificationChannel } from "@/src/modules/platform/domain/notification-types";
import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";

function buildRequestBody(message: { destination: { email?: string }; subject: string; body: string }) {
  const from = process.env.NOTIFICATION_EMAIL_FROM;

  return {
    to: message.destination.email,
    ...(from ? { from } : {}),
    subject: message.subject,
    // `text` is the field Resend (https://api.resend.com/emails) requires; `body` stays for
    // generic webhook gateways that already read it.
    text: message.body,
    body: message.body,
  };
}

/**
 * The email channel: it skips silently when the destination has no email (an account email is
 * optional, `password-reset-delivery-slice.md` §5), otherwise POSTs a small JSON body to the
 * configured HTTPS gateway as a resilience command (`withResilience` owns the timeout, breaker, and
 * bulkhead). A missing URL, a rejected request, or a timeout throws — the caller isolates and logs
 * the failure (§9).
 */
export function createEmailNotificationChannel(): NotificationChannel {
  return {
    kind: "email",
    async send(message) {
      if (!message.destination.email) {
        return;
      }

      const url = process.env.NOTIFICATION_EMAIL_WEBHOOK_URL;

      if (!url) {
        throw new Error("Email notifications are not configured: set NOTIFICATION_EMAIL_WEBHOOK_URL.");
      }

      const apiKey = process.env.NOTIFICATION_EMAIL_API_KEY;

      const outcome = await withResilience(DEPENDENCY_POLICIES.email, async (signal) => {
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
          throw new DependencyRejected(`The email gateway rejected the request (${response.status}).`);
        }
      });

      if (!outcome.ok) {
        throw new Error(
          outcome.reason === "timeout"
            ? "The email gateway timed out."
            : (outcome.detail ?? "The email gateway could not be reached."),
        );
      }
    },
  };
}

let channel: NotificationChannel | undefined;

export function getEmailNotificationChannel(): NotificationChannel {
  channel ??= createEmailNotificationChannel();

  return channel;
}

export function resetEmailNotificationChannelForTesting() {
  channel = undefined;
}
