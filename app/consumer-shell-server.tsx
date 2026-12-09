import type { ReactNode } from "react";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountMenuLabels } from "@/src/modules/experience/localize";
import { OkkhorConsumerShell, type ConsumerShellViewer } from "@/src/modules/experience/ui/consumer";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getSettingsViewer } from "./settings-session";

function initialsOf(displayName: string): string {
  const letters = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");

  return letters.join("") || "?";
}

/**
 * Server composition wrapper for the `okhor-new` Consumer Archive routes. It lives at the `app/`
 * root (alongside the other shared session helpers) because both lanes render it — the `(site)`
 * pages and the `(staff)` authoring studio.
 */
export async function ConsumerShellServer({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const viewer = await getSettingsViewer();

  let unreadCount = 0;
  let theme: "dark" | "light" = "dark";
  let shellViewer: ConsumerShellViewer | undefined;
  let planLabel: string | undefined;

  if (viewer) {
    const [preferences, unread, membership] = await Promise.all([
      getPreferences(viewer.actor),
      countUnreadNotifications({ id: viewer.user.id }),
      getMembershipState(viewer.user.id),
    ]);

    unreadCount = unread;
    theme = preferences.theme === "light" ? "light" : "dark";
    planLabel =
      membership.status === "active"
        ? t(locale, "account.menu.planMember")
        : t(locale, "account.menu.planFree");
    shellViewer = {
      id: viewer.user.id,
      name: viewer.user.displayName,
      initials: initialsOf(viewer.user.displayName),
      roles: viewer.user.roles,
    };
  }

  return (
    <OkkhorConsumerShell
      theme={theme}
      unreadCount={unreadCount}
      viewer={shellViewer}
      planLabel={planLabel}
      accountMenuLabels={buildAccountMenuLabels(locale)}
    >
      {children}
    </OkkhorConsumerShell>
  );
}
