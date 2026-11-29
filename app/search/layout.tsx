import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search | Okkhor",
  description: "Search published research and community discussions across the Okkhor corpus.",
};

type SearchLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/search` shell. The edge middleware rejects unauthenticated requests and the search
 * endpoint re-checks the session defensively (`discovery-slice.md` §7).
 */
export default async function SearchLayout({ children }: SearchLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.search.eyebrow")} title={t(locale, "layout.search.title")}>
      {children}
    </WorkspaceShell>
  );
}
