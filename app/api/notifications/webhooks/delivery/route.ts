import type { NextRequest } from "next/server";

import { notificationErrorResponse, notificationJson } from "@/src/modules/notifications/api/notification-http";
import { recordSuppression } from "@/src/modules/notifications/application/notification-suppression-service";
import { NotificationError } from "@/src/modules/notifications/domain/notification-errors";
import {
  DELIVERY_WEBHOOK_SIGNATURE_HEADER,
  verifyDeliveryWebhookSignature,
} from "@/src/modules/notifications/infrastructure/notification-webhook-signature";

export const runtime = "nodejs";

/** The delivery outcomes a gateway may report. `manual` is an administrator action, never a webhook. */
const WEBHOOK_REASONS = new Set(["bounce", "complaint"]);

/**
 * `POST /api/notifications/webhooks/delivery` — the outbound notification gateway's bounce/complaint
 * callback. It is a **server-to-server** endpoint, so it is exempt from the CSRF filter and instead
 * gated by a shared-secret HMAC over the **raw** body (`verifyDeliveryWebhookSignature`), which is
 * read before anything is parsed (`notifications-slice.md` §6.7, §7).
 *
 * A verified event records a suppression for its destination: the fan-out then skips that address,
 * so a known-bad contact point is never messaged again. The call is idempotent on `(channel,
 * address)` — a gateway retry neither duplicates the row nor reorders the administrator list.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();

    // Fail closed: the signature is verified over the exact bytes before the payload is trusted.
    verifyDeliveryWebhookSignature(rawBody, request.headers.get(DELIVERY_WEBHOOK_SIGNATURE_HEADER));

    const body = JSON.parse(rawBody) as { channel?: unknown; address?: unknown; reason?: unknown };

    if (typeof body.reason !== "string" || !WEBHOOK_REASONS.has(body.reason)) {
      throw new NotificationError(
        'A delivery webhook reason must be "bounce" or "complaint".',
        "NOTIFICATION_VALIDATION_FAILED",
        400,
      );
    }

    const suppression = await recordSuppression({
      channel: body.channel,
      address: body.address,
      reason: body.reason,
      source: "webhook",
    });

    return notificationJson({ suppression });
  } catch (error) {
    return notificationErrorResponse(error, request);
  }
}
