import { createHmac, timingSafeEqual } from "node:crypto";

import { NotificationError } from "@/src/modules/notifications/domain/notification-errors";

/**
 * The header the delivery gateway signs its callbacks with. Mirrors the provider webhooks' raw-body
 * HMAC (`stripe-provider.ts`): the signature is computed over the **exact** request bytes, which is
 * why the route reads `rawBody` untouched before parsing it (`CLOUDFLARE_STREAM_WEBHOOK_SECRET`
 * precedent).
 */
export const DELIVERY_WEBHOOK_SIGNATURE_HEADER = "x-okkhorsignature";

/** The shared secret `NOTIFICATION_DELIVERY_WEBHOOK_SECRET` the callback signature is verified with. */
function resolveSigningSecret(): string | undefined {
  const secret = process.env.NOTIFICATION_DELIVERY_WEBHOOK_SECRET?.trim();

  return secret ? secret : undefined;
}

/** Compares two hex digests in constant time; a length mismatch is a non-match, never a throw. */
function hexDigestMatches(expectedHex: string, providedHex: string): boolean {
  const expected = Buffer.from(expectedHex, "hex");
  const provided = Buffer.from(providedHex, "hex");

  if (expected.length === 0 || expected.length !== provided.length) {
    return false;
  }

  return timingSafeEqual(expected, provided);
}

/**
 * Verifies a delivery-callback signature. The header is either the bare lowercase hex digest or the
 * `sha256=<hex>` form, so a gateway that prefixes the algorithm is accepted. Fails **closed**: an
 * unconfigured secret, a missing header, or a bad digest all raise `NOTIFICATION_SIGNATURE_INVALID`
 * (401) — the endpoint never records a suppression on an unverified call.
 */
export function verifyDeliveryWebhookSignature(rawBody: string, signatureHeader: string | null): void {
  const secret = resolveSigningSecret();

  if (!secret) {
    throw new NotificationError(
      "Delivery webhook signing is not configured: set NOTIFICATION_DELIVERY_WEBHOOK_SECRET.",
      "NOTIFICATION_SIGNATURE_INVALID",
      401,
    );
  }

  const provided = signatureHeader?.trim().replace(/^sha256=/i, "");

  if (!provided) {
    throw new NotificationError("A delivery webhook signature is required.", "NOTIFICATION_SIGNATURE_INVALID", 401);
  }

  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

  if (!hexDigestMatches(expected, provided)) {
    throw new NotificationError("The delivery webhook signature is invalid.", "NOTIFICATION_SIGNATURE_INVALID", 401);
  }
}
