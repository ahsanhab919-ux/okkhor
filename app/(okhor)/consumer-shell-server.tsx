import type { ReactNode } from "react";

import { OkkhorConsumerShell, type ConsumerShellViewer } from "@/src/modules/experience/ui/consumer";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getSettingsViewer } from "../settings-session";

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
  const viewer = await getSettingsViewer();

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
    <OkkhorConsumerShell theme={theme} unreadCount={unreadCount} viewer={shellViewer}>
      {children}
    </OkkhorConsumerShell>
  );
}
