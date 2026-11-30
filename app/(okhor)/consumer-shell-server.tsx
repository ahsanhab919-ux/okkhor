import type { ReactNode } from "react";

import { OkkhorConsumerShell, type ConsumerShellViewer } from "@/src/modules/experience/ui/consumer";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getLocale } from "../i18n";
import { getSettingsViewer } from "../settings-session";
import { getConsumerShellLabels } from "./okhor-copy";

function initialsOf(displayName: string): string {
  const letters = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");

  return letters.join("") || "?";
}

/** Server composition wrapper for the `okhor-new` Consumer Archive routes. */
export async function ConsumerShellServer({ children }: { children: ReactNode }) {
  const [viewer, locale] = await Promise.all([getSettingsViewer(), getLocale()]);

  let unreadCount = 0;
  let theme: "dark" | "light" = "dark";
  let shellViewer: ConsumerShellViewer | undefined;

  if (viewer) {
    const [preferences, unread] = await Promise.all([
      getPreferences(viewer.actor),
      countUnreadNotifications({ id: viewer.user.id }),
    ]);

    unreadCount = unread;
    theme = preferences.theme === "light" ? "light" : "dark";
    shellViewer = {
      id: viewer.user.id,
      name: viewer.user.displayName,
      initials: initialsOf(viewer.user.displayName),
      roles: viewer.user.roles,
    };
  }

  return (
    <OkkhorConsumerShell
      labels={getConsumerShellLabels(locale)}
      locale={locale}
      theme={theme}
      unreadCount={unreadCount}
      viewer={shellViewer}
    >
      {children}
    </OkkhorConsumerShell>
  );
}
