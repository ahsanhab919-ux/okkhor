import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Settings | Okkhor",
  description: "Your Okkhor account details and archive preferences.",
};

type SettingsLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/settings` shell. The edge middleware already rejects unauthenticated requests; the page and
 * the settings endpoint re-check the session defensively (`settings-slice.md` §7).
 */
export default async function SettingsLayout({ children }: SettingsLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.settings.eyebrow")} title={t(locale, "layout.settings.title")}>
      {children}
    </WorkspaceShell>
  );
}
