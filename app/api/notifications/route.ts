import type { NextRequest } from "next/server";

import { normalizeLocale } from "@/src/modules/experience/i18n";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { notificationErrorResponse, notificationJson } from "@/src/modules/notifications/api/notification-http";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";
import { nextNotificationCursor } from "@/src/modules/notifications/domain/notification-pagination";
import { listNotificationsSchema } from "@/src/modules/notifications/domain/notification-schemas";

import { toInboxItems } from "@/app/(site)/[locale]/inbox/inbox-copy";

import { resolveNotificationActor } from "./notification-actor";

export const runtime = "nodejs";

/**
 * The caller's inbox, newest first. The optional keyset cursor (`beforeCreatedAt`/`beforeId`)
 * resumes strictly after the previous page so "Load more" never skips or repeats a row, and the
 * optional `category`/`unread` narrow the page server-side (`notifications-slice.md` §6). Rows are
 * returned raw (`notifications`) and, for the consumer inbox island, resolved to client-safe rows
 * (`items`) in the requested `locale` (`ADR-002`); `nextCursor` is `null` when the page was not full.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveNotificationActor(request);
    const params = request.nextUrl.searchParams;
    const locale = normalizeLocale(params.get("locale") ?? undefined);
    const query = listNotificationsSchema.parse({
      limit: params.get("limit"),
      beforeCreatedAt: params.get("beforeCreatedAt"),
      beforeId: params.get("beforeId"),
      category: params.get("category"),
      unread: params.get("unread"),
    });
    const notifications = await listNotifications(actor, query);

    return notificationJson({
      notifications,
      items: toInboxItems(notifications, locale),
      nextCursor: nextNotificationCursor(notifications, query.limit),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return notificationErrorResponse(error, request);
  }
}
