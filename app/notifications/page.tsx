import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";
import { MarkAllReadButton } from "@/src/modules/notifications/ui/notification-actions";
import { NotificationList } from "@/src/modules/notifications/ui/notification-list";

import { getLocale } from "../i18n";
import { resolveNotificationCopy } from "./notification-copy";
import { getNotificationsViewer } from "../notifications-session";

export const dynamic = "force-dynamic";

/**
 * The notifications page, aligned to the Stitch "Notification Center": a hero carrying the title,
 * lead and the mark-all action, over the recency-grouped inbox. Every rendered value is a real
 * notification field; the "End of Notifications" flourish and the timeline slider the design draws
 * are decorative and backed by nothing, so they are omitted.
 */
export default async function NotificationsPage() {
  const locale = await getLocale();
  const viewer = await getNotificationsViewer();
  const stored = viewer ? await listNotifications(viewer.actor, { limit: 20 }) : [];
  const notifications = stored.map((row) => ({ ...row, ...resolveNotificationCopy(locale, row) }));
  const hasUnread = notifications.some((notification) => !notification.readAt);

  return (
    <div className="inbox-page">
      <header className="inbox-hero">
        <div className="inbox-hero__copy">
          <h1 className="inbox-hero__title">{t(locale, "library.notifications.hero.title")}</h1>
          <p className="inbox-hero__lead">{t(locale, "library.notifications.hero.lead")}</p>
        </div>
        {hasUnread ? (
          <MarkAllReadButton
            labels={{
              markAllRead: t(locale, "library.notifications.markAllRead"),
              marking: t(locale, "library.notifications.marking"),
              error: t(locale, "library.notifications.error"),
            }}
          />
        ) : null}
      </header>

      <NotificationList
        notifications={notifications}
        labels={{
          emptyLead: t(locale, "library.notifications.emptyLead"),
          emptyLink: t(locale, "library.notifications.emptyLink"),
          emptyTrail: t(locale, "library.notifications.emptyTrail"),
          groupToday: t(locale, "library.notifications.group.today"),
          groupYesterday: t(locale, "library.notifications.group.yesterday"),
          groupEarlier: t(locale, "library.notifications.group.earlier"),
          view: t(locale, "library.notifications.view"),
          markRead: {
            markRead: t(locale, "library.notifications.markRead"),
            marking: t(locale, "library.notifications.marking"),
            error: t(locale, "library.notifications.error"),
          },
        }}
      />
    </div>
  );
}
