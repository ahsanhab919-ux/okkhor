import type { NextRequest } from "next/server";

import { resolveNotificationAdmin } from "@/app/api/notifications/notification-admin-actor";
import { notificationErrorResponse, notificationJson } from "@/src/modules/notifications/api/notification-http";
import { listSuppressions } from "@/src/modules/notifications/application/notification-suppression-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/**
 * `GET /api/admin/notifications/suppressions` — the administrator's view of every suppressed
 * delivery destination, newest first. Requires the `communications` scope; an unauthenticated caller
 * gets 401 and a non-holder 403 (`notifications-slice.md` §6.7, §7).
 */
export async function GET(request: NextRequest) {
  try {
    await resolveNotificationAdmin(request);
    const suppressions = await listSuppressions();

    return notificationJson({ suppressions });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return notificationErrorResponse(error, request);
  }
}
