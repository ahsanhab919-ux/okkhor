import type { Metadata } from "next";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Feedback | Okkhor",
  description: "Share your thoughts with the Okkhor archive team.",
};

type FeedbackLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/feedback` shell. The edge middleware already rejects unauthenticated requests; the page and
 * the feedback endpoint re-check the session defensively (`feedback-slice.md` §7).
 */
export default async function FeedbackLayout({ children }: FeedbackLayoutProps) {
  const locale = await getLocale();

  return (
    <WorkspaceShell eyebrow={t(locale, "layout.feedback.eyebrow")} title={t(locale, "layout.feedback.title")}>
      {children}
    </WorkspaceShell>
  );
}
