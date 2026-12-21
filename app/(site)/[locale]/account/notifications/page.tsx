import { redirect } from "next/navigation";

import {
  NotificationCenterScreen,
} from "@/src/modules/experience/ui/consumer/notification-center-screen";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";
import { nextNotificationCursor } from "@/src/modules/notifications/domain/notification-pagination";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";
import { inboxLabels, toInboxItems } from "../../inbox/inbox-copy";

export const dynamic = "force-dynamic";

export const metadata = { title: "Notifications · Okkhor" };

/** The first page the SSR render hands the island; "Load more" fetches the next page at this size. */
const INBOX_PAGE_SIZE = 20;

/** The Hub Notifications tab: the relocated inbox inside the account shell. */
export default async function AccountNotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fnotifications");
  }

  const [locale, stored] = await Promise.all([
    getLocaleFromParams(params),
    listNotifications({ id: viewer.user.id }, { limit: INBOX_PAGE_SIZE }),
  ]);

  const items = toInboxItems(stored, locale);
  const unreadCount = items.filter((item) => !item.read).length;
  const cursor = nextNotificationCursor(stored, INBOX_PAGE_SIZE);

  return (
    <NotificationCenterScreen
      items={items}
      labels={inboxLabels(locale, unreadCount)}
      cursor={cursor}
      locale={locale}
    />
  );
}
