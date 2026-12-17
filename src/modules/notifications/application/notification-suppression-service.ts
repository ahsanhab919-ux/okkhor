import { randomUUID } from "node:crypto";

import { NotificationError } from "@/src/modules/notifications/domain/notification-errors";
import {
  isSuppressibleChannel,
  isSuppressionReason,
  normalizeSuppressionAddress,
  type NotificationSuppression,
  type NotificationSuppressionSource,
  type SuppressibleChannel,
} from "@/src/modules/notifications/domain/notification-suppression";
import { getNotificationSuppressionRepository } from "@/src/modules/notifications/infrastructure/notification-suppression-repository";

/** The unvalidated shape an ingest channel (the signed webhook or the admin API) hands in. */
export type RecordSuppressionInput = {
  channel: unknown;
  address: unknown;
  reason: unknown;
  source: NotificationSuppressionSource;
};

/**
 * Records a suppressed delivery destination for a signed gateway event or an administrator. The
 * address is validated and **normalized** before it is stored, so a bounce reported as
 * `Ops@Example.com ` and a fan-out check for `ops@example.com` compare equal. An unusable channel,
 * address, or reason is a `NOTIFICATION_VALIDATION_FAILED` (400) — the endpoint never stores a
 * suppression it cannot later match.
 */
export async function recordSuppression(input: RecordSuppressionInput): Promise<NotificationSuppression> {
  if (!isSuppressibleChannel(input.channel)) {
    throw new NotificationError(
      'Suppression channel must be "email" or "sms".',
      "NOTIFICATION_VALIDATION_FAILED",
      400,
    );
  }

  if (typeof input.address !== "string" || input.address.trim() === "") {
    throw new NotificationError("Suppression address is required.", "NOTIFICATION_VALIDATION_FAILED", 400);
  }

  if (!isSuppressionReason(input.reason)) {
    throw new NotificationError(
      'Suppression reason must be "bounce", "complaint", or "manual".',
      "NOTIFICATION_VALIDATION_FAILED",
      400,
    );
  }

  const address = normalizeSuppressionAddress(input.channel, input.address);

  if (address === "") {
    throw new NotificationError("Suppression address has no deliverable form.", "NOTIFICATION_VALIDATION_FAILED", 400);
  }

  return getNotificationSuppressionRepository().addSuppression({
    id: randomUUID(),
    channel: input.channel,
    address,
    reason: input.reason,
    source: input.source,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Whether a message to `(channel, address)` should be suppressed. The address is normalized the
 * same way a stored suppression is, so the check is order- and case-insensitive for email and
 * punctuation-insensitive for phone numbers.
 */
export async function isDestinationSuppressed(channel: SuppressibleChannel, address: string): Promise<boolean> {
  return getNotificationSuppressionRepository().isSuppressed(channel, normalizeSuppressionAddress(channel, address));
}

/** Every suppression, newest first — the administrator surface's list. */
export async function listSuppressions(): Promise<NotificationSuppression[]> {
  return getNotificationSuppressionRepository().listSuppressions();
}

/**
 * Clears one suppression — the administrator "clear". An unknown id raises
 * `NOTIFICATION_SUPPRESSION_NOT_FOUND` (404), mirroring the inbox's not-found contract so the
 * endpoint is not an existence oracle.
 */
export async function clearSuppression(id: string): Promise<NotificationSuppression> {
  const existing = await getNotificationSuppressionRepository().getSuppressionById(id);

  if (!existing) {
    throw new NotificationError("Suppression was not found.", "NOTIFICATION_SUPPRESSION_NOT_FOUND", 404);
  }

  await getNotificationSuppressionRepository().removeSuppression(id);

  return existing;
}
