import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Browse by Category | Okkhor",
  description: "Browse community discussions by category.",
};

type CategoriesLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/categories` shell. The edge middleware already rejects unauthenticated requests, so the
 * category pages sit inside the same protected workspace as `/community` (`topic-browse-slice.md`
 * §8).
 */
export default async function CategoriesLayout({ children }: CategoriesLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.categories.eyebrow")} title={t(locale, "layout.categories.title")}>
      {children}
    </WorkspaceShell>
  );
}
