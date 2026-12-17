import type { NextRequest } from "next/server";

import { resolveNotificationAdmin } from "@/app/api/notifications/notification-admin-actor";
import { notificationErrorResponse, notificationJson } from "@/src/modules/notifications/api/notification-http";
import { clearSuppression } from "@/src/modules/notifications/application/notification-suppression-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/**
 * `DELETE /api/admin/notifications/suppressions/[id]` — clears one suppression so the destination is
 * deliverable again. Requires the `communications` scope; an unknown id is a
 * `NOTIFICATION_SUPPRESSION_NOT_FOUND` (404), never a confirmation (`notifications-slice.md` §6.7,
 * §7).
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await resolveNotificationAdmin(request);
    const { id } = await context.params;
    const suppression = await clearSuppression(id);

    return notificationJson({ removed: true, suppression });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return notificationErrorResponse(error, request);
  }
}
