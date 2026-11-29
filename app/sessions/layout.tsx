import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Journal Club Sessions | Okkhor",
  description: "Scheduled journal-club sessions on published research items, and your RSVP.",
};

type SessionsLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/sessions` shell. The edge middleware already rejects unauthenticated requests; every
 * sessions endpoint re-checks the session defensively (`journal-club-sessions-slice.md` §7, §13.8).
 */
export default async function SessionsLayout({ children }: SessionsLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.sessions.eyebrow")} title={t(locale, "layout.sessions.title")}>
      {children}
    </WorkspaceShell>
  );
}
