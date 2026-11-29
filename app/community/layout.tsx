import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community Hub | Okkhor",
  description: "Discuss research, curriculum, and scholarly practice with the Okkhor community.",
};

type CommunityLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/community` shell. The edge middleware already rejects unauthenticated requests; every
 * community endpoint re-checks the session defensively (`community-slice.md` §7).
 */
export default async function CommunityLayout({ children }: CommunityLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.community.eyebrow")} title={t(locale, "layout.community.title")}>
      {children}
    </WorkspaceShell>
  );
}
