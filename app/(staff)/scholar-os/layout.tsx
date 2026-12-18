import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { t, type MessageKey } from "@/src/modules/experience/i18n";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { ScholarOsShell } from "@/src/modules/experience/ui/scholar-os/scholar-os-shell";
import {
  SCHOLAR_OS_SCREENS,
  SCHOLAR_OS_SCREEN_ICONS,
  SCHOLAR_OS_SIDEBAR_ICON,
  type ScholarOsNavItem,
  type ScholarOsShellLabels,
  type ScholarOsTab,
} from "@/src/modules/experience/ui/scholar-os/types";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getLocale } from "../../i18n-cookie";
import { getSettingsViewer } from "../../settings-session";

import {
  SCREEN_LABEL_KEYS,
  SCREEN_SHORT_LABEL_KEYS,
  SCREEN_TAB_KEYS,
  screenHref,
} from "./scholar-os-copy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Scholar OS | Okkhor",
};

/** The badge under the member's name. Staff never reach this shell, so it is scholar vs learner. */
function resolveTierKey(roles: readonly UserRole[]): MessageKey {
  return roles.includes("scholar")
    ? "shell.scholarOs.tier.scholar"
    : "shell.scholarOs.tier.learner";
}

/** The avatar mark for a display name — the first letters of its first two words. */
function initialsOf(displayName: string): string {
  const letters = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");

  return letters.join("") || "?";
}

/**
 * The Scholar OS shell's composition root (`ADR-010` rollout step 5). It resolves everything the
 * chrome needs — the member, their unread count, their archive theme, and the localized copy — and
 * gates the workspace to verified scholars and administrators (`canAuthor`).
 */
export default async function ScholarOsLayout({ children }: { children: ReactNode }) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fscholar-os");
  }

  // Members only: the owner and admins are not creators (spec §5). The edge already sends a staff
  // session to its own area; this names the same destination so the two cannot disagree.
  if (viewer.claims.aud === "staff") {
    redirect(viewer.claims.staffTier === "owner" ? "/owner" : "/admin-console");
  }

  const locale = await getLocale();
  const [preferences, unreadCount] = await Promise.all([
    getPreferences(viewer.actor),
    countUnreadNotifications({ id: viewer.user.id }),
  ]);

  const resolvedTheme = preferences.theme === "light" ? "light" : "dark";

  if (!canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} theme={resolvedTheme} />;
  }

  const navItems: ScholarOsNavItem[] = SCHOLAR_OS_SCREENS.map((screen) => ({
    screen,
    href: screenHref(screen),
    label: t(locale, SCREEN_LABEL_KEYS[screen]),
    shortLabel: t(locale, SCREEN_SHORT_LABEL_KEYS[screen]),
    icon: SCHOLAR_OS_SCREEN_ICONS[screen],
  }));

  const tabs: ScholarOsTab[] = SCHOLAR_OS_SCREENS.map((screen) => ({
    screen,
    href: screenHref(screen),
    label: t(locale, SCREEN_TAB_KEYS[screen]),
  }));

  const labels: ScholarOsShellLabels = {
    sidebarTitle: t(locale, "shell.scholarOs.sidebarTitle"),
    sidebarSubtitle: t(locale, "shell.scholarOs.sidebarSubtitle"),
    brand: t(locale, "shell.scholarOs.brand"),
    sidebarIcon: SCHOLAR_OS_SIDEBAR_ICON,
    returnToArchiveTitle: t(locale, "shell.scholarOs.returnToArchiveTitle"),
    newUpload: t(locale, "shell.scholarOs.newUpload"),
    allEpisodes: t(locale, "shell.scholarOs.allEpisodes"),
    support: t(locale, "shell.scholarOs.support"),
    exit: t(locale, "shell.scholarOs.exit"),
    backToArchive: t(locale, "shell.scholarOs.backToArchive"),
    openMenu: t(locale, "shell.scholarOs.openMenu"),
    toggleTheme: t(locale, "shell.scholarOs.toggleTheme"),
    toggleThemeTitle: t(locale, "shell.scholarOs.toggleThemeTitle"),
    notifications: t(locale, "shell.scholarOs.notifications"),
    settings: t(locale, "shell.scholarOs.settings"),
    openProfile: t(locale, "shell.scholarOs.openProfile"),
    dismissToast: t(locale, "shell.scholarOs.dismissToast"),
    supportToast: t(locale, "shell.scholarOs.supportToast"),
  };

  return (
    <ScholarOsShell
      labels={labels}
      navItems={navItems}
      tabs={tabs}
      theme={resolvedTheme}
      unreadCount={unreadCount}
      viewer={{
        name: viewer.user.displayName,
        initials: initialsOf(viewer.user.displayName),
        tierBadge: t(locale, resolveTierKey(viewer.user.roles)),
      }}
    >
      {children}
    </ScholarOsShell>
  );
}
