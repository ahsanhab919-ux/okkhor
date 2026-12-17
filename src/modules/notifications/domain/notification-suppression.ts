import type { NotificationChannel, NotificationDestination } from "@/src/modules/platform/domain/notification-types";

/**
 * The two channel kinds that make a real outbound network call and therefore can *bounce* (the
 * address is undeliverable) or be *complained about* (the recipient marked it spam). The `log`
 * channel never leaves the process, so it is never suppressed.
 */
export type SuppressibleChannel = Extract<NotificationChannel["kind"], "email" | "sms">;

/** Why a destination was suppressed. `manual` is an administrator's own block, never a gateway's word. */
export type NotificationSuppressionReason = "bounce" | "complaint" | "manual";

/** Who recorded the suppression: the signed gateway webhook, or an administrator through the admin API. */
export type NotificationSuppressionSource = "webhook" | "admin";

/**
 * One suppressed delivery destination. `address` is stored in the channel's **normalized** form
 * (`normalizeSuppressionAddress`), so the same address never enters the store twice and the fan-out
 * check compares like with like. No contact point is ever joined back into identity — the row holds
 * the address alone, exactly as the notification store holds bare ids.
 */
export type NotificationSuppression = {
  id: string;
  channel: SuppressibleChannel;
  /** The channel-normalized destination (lowercased email, digits-only phone number). */
  address: string;
  reason: NotificationSuppressionReason;
  source: NotificationSuppressionSource;
  createdAt: string;
};

/** The suppression persistence port. `(channel, address)` is the identity: adding twice is idempotent. */
export type NotificationSuppressionRepository = {
  /** Records (or refreshes) a suppression; returns the stored row. Never duplicates `(channel, address)`. */
  addSuppression(suppression: NotificationSuppression): Promise<NotificationSuppression>;
  /** Whether `(channel, address)` is currently suppressed. `address` must already be normalized. */
  isSuppressed(channel: SuppressibleChannel, address: string): Promise<boolean>;
  /** Every suppression, newest first, for the administrator surface. */
  listSuppressions(): Promise<NotificationSuppression[]>;
  getSuppressionById(id: string): Promise<NotificationSuppression | undefined>;
  /** Removes a suppression (the administrator "clear"); returns whether a row was removed. */
  removeSuppression(id: string): Promise<boolean>;
};

export function isSuppressibleChannel(value: unknown): value is SuppressibleChannel {
  return value === "email" || value === "sms";
}

export function isSuppressionReason(value: unknown): value is NotificationSuppressionReason {
  return value === "bounce" || value === "complaint" || value === "manual";
}

const SUPPRESSION_REASONS: readonly NotificationSuppressionReason[] = ["bounce", "complaint", "manual"];

export function listSuppressionReasons(): readonly NotificationSuppressionReason[] {
  return SUPPRESSION_REASONS;
}

/**
 * Canonicalizes an address so a suppression recorded from a gateway's bounce payload matches the
 * address the fan-out later checks. Email is trimmed and lowercased (addresses are case-insensitive
 * in the local part by convention, and a gateway lowercases too); a phone number keeps only its
 * digits, so `+880 171…` and `0171…`-style separators collapse to one comparable form.
 */
export function normalizeSuppressionAddress(channel: SuppressibleChannel, address: string): string {
  const trimmed = address.trim();

  return channel === "email" ? trimmed.toLowerCase() : trimmed.replace(/\D/g, "");
}

/**
 * The `(channel, address)` a message would be delivered to, or `undefined` when the channel's
 * contact point is absent. Used by the fan-out to decide whether to skip a channel before it sends.
 */
export function suppressionAddressFor(
  kind: NotificationChannel["kind"],
  destination: NotificationDestination,
): { channel: SuppressibleChannel; address: string } | undefined {
  if (kind === "email" && destination.email) {
    return { channel: "email", address: normalizeSuppressionAddress("email", destination.email) };
  }

  if (kind === "sms" && destination.phoneNumber) {
    return { channel: "sms", address: normalizeSuppressionAddress("sms", destination.phoneNumber) };
  }

  return undefined;
}
