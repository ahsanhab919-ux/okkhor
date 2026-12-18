import { redirect } from "next/navigation";

import {
  NotificationCenterScreen,
} from "@/src/modules/experience/ui/consumer/notification-center-screen";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";
import { nextNotificationCursor } from "@/src/modules/notifications/domain/notification-pagination";

import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

import { ConsumerShellServer } from "../../../consumer-shell-server";
import { inboxLabels, toInboxItems } from "./inbox-copy";

/** The first page the SSR render hands the island; "Load more" fetches the next page at this size. */
const INBOX_PAGE_SIZE = 20;

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Notification Center · Okkhor",
  description: "Outcomes from moderation, publishing, and journal-club sessions in one place.",
};

/**
 * The `okhor-new` Notification Center (`ADR-010` rollout step 5) at `/inbox`, inside the consumer
 * archive shell. It is the okhor-new port of the same data the legacy `/notifications` page renders
 * (`notifications-slice.md` §7); the legacy route is untouched, so this is an additive route. The
 * page resolves the viewer, their inbox, and the active locale server-side and hands the island only
 * plain strings (`ADR-002`).
 */
export default async function InboxPage({ params }: { params: Promise<{ locale: string }> }) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Finbox");
  }

  const [locale, stored] = await Promise.all([
    getLocaleFromParams(params),
    listNotifications({ id: viewer.user.id }, { limit: INBOX_PAGE_SIZE }),
  ]);

  const items = toInboxItems(stored, locale);
  const unreadCount = items.filter((item) => !item.read).length;
  const cursor = nextNotificationCursor(stored, INBOX_PAGE_SIZE);

  return (
    <ConsumerShellServer locale={locale}>
      <NotificationCenterScreen
        items={items}
        labels={inboxLabels(locale, unreadCount)}
        cursor={cursor}
        locale={locale}
      />
    </ConsumerShellServer>
  );
}
