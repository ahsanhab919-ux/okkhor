import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { NotificationCenterScreen } from "@/src/modules/experience/ui/consumer";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";
import { inboxLabels, toInboxItems } from "../../inbox/inbox-copy";

export const dynamic = "force-dynamic";

export const metadata = { title: "Notifications · Okkhor" };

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
    listNotifications({ id: viewer.user.id }, { limit: 20 }),
  ]);

  const items = toInboxItems(stored, locale);
  const unreadCount = items.filter((item) => !item.read).length;

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.notifications.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.notifications.lead")}
        </p>
      </header>

      <NotificationCenterScreen items={items} labels={inboxLabels(locale, unreadCount)} />
    </section>
  );
}
