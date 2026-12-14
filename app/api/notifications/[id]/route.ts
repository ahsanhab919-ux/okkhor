import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { notificationErrorResponse, notificationJson } from "@/src/modules/notifications/api/notification-http";
import { dismissNotification } from "@/src/modules/notifications/application/notification-service";

import { resolveNotificationActor } from "../notification-actor";

export const runtime = "nodejs";

/**
 * Dismisses one of the caller's notifications — a member-scoped hard delete (`notifications-slice.md`
 * §6, §7). A notification the caller does not own, or an unknown id, is the same `NOTIFICATION_NOT_FOUND`
 * (404), so the endpoint can neither delete nor probe another member's row. Returns whether a row was
 * removed.
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveNotificationActor(request);
    const { id } = await context.params;
    const removed = await dismissNotification(actor, id);

    return notificationJson({ removed });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return notificationErrorResponse(error, request);
  }
}
