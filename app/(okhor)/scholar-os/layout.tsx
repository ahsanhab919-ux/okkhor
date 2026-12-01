import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { t, type MessageKey } from "@/src/modules/experience/i18n";
import {
  SCHOLAR_OS_SCREENS,
  SCHOLAR_OS_SCREEN_ICONS,
  SCHOLAR_OS_SIDEBAR_ICON,
  ScholarOsShell,
  type ScholarOsNavItem,
  type ScholarOsShellLabels,
  type ScholarOsTab,
} from "@/src/modules/experience/ui/scholar-os";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getLocale } from "../../i18n";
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

/** The badge under the member's name: their highest granted role, in the shell's voice. */
function resolveTierKey(roles: readonly string[]): MessageKey {
  if (roles.includes("admin")) {
    return "shell.scholarOs.tier.admin";
  }

  if (roles.includes("scholar")) {
    return "shell.scholarOs.tier.scholar";
  }

  return "shell.scholarOs.tier.learner";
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

  const locale = await getLocale();
  const [preferences, unreadCount] = await Promise.all([
    getPreferences(viewer.actor),
    countUnreadNotifications({ id: viewer.user.id }),
  ]);

  const resolvedTheme = preferences.theme === "light" ? "light" : "dark";

  if (!canAuthor(viewer.user.roles)) {
    return (
      <div
        className={`${resolvedTheme === "dark" ? "dark " : ""}okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6`}
      >
        <section
          role="alert"
          className="max-w-lg w-full p-8 rounded-2xl bg-surface-container border border-outline-variant/25 shadow-xl space-y-4"
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">verified_user</span>
            {t(locale, "shell.scholarOs.gate.eyebrow")}
          </span>
          <h1 className="font-headline text-2xl font-extrabold text-on-surface">
            {t(locale, "shell.scholarOs.gate.title")}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t(locale, "shell.scholarOs.gate.lead")}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/scholar-verify"
              className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
            >
              {t(locale, "shell.scholarOs.gate.apply")}
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface"
            >
              {t(locale, "shell.scholarOs.gate.back")}
            </Link>
          </div>
        </section>
      </div>
    );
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
