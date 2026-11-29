import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile | Okkhor",
  description: "Your Okkhor profile: what you have written and what you have saved.",
};

type ProfileLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/profile` shell. The edge middleware already rejects unauthenticated requests; the page
 * re-checks the session defensively (`member-profile-slice.md` §7).
 */
export default async function ProfileLayout({ children }: ProfileLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.profile.eyebrow")} title={t(locale, "layout.profile.title")}>
      {children}
    </WorkspaceShell>
  );
}
