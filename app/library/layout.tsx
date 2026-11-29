import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Library | Okkhor",
  description: "Your saved research items, kept newest-saved first.",
};

type LibraryLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/library` shell. The edge middleware already rejects unauthenticated requests; the page and
 * every library endpoint re-check the session defensively (`library-slice.md` §7).
 */
export default async function LibraryLayout({ children }: LibraryLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.library.eyebrow")} title={t(locale, "layout.library.title")}>
      {children}
    </WorkspaceShell>
  );
}
