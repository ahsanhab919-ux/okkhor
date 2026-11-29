import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Notifications | Okkhor",
  description: "Outcomes from moderation and reporting, newest first.",
};

type NotificationsLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/notifications` shell. The edge middleware already rejects unauthenticated requests; the page
 * and every notifications endpoint re-check the session defensively (`notifications-slice.md` §7).
 */
export default async function NotificationsLayout({ children }: NotificationsLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell
      eyebrow={t(locale, "layout.notifications.eyebrow")}
      title={t(locale, "layout.notifications.title")}
    >
      {children}
    </WorkspaceShell>
  );
}
