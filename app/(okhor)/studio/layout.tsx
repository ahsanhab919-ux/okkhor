import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";

import { ConsumerShellServer } from "../consumer-shell-server";
import { getStudioViewer } from "./studio-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Authoring Studio | Okkhor",
  description: "Author and publish Bangla research summaries.",
};

type StudioLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/studio` gate, in the `okhor-new` shell. The edge middleware already rejects unauthenticated
 * requests; this server-side check enforces the author role before any authoring UI is rendered
 * (`ADR-001`). A non-author gets the shell's restricted card instead of the studio chrome.
 */
export default async function StudioLayout({ children }: StudioLayoutProps) {
  const locale = await getLocale();
  const viewer = await getStudioViewer();

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return (
      <div className="okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
        <section
          role="alert"
          className="max-w-lg w-full p-8 rounded-2xl bg-surface-container border border-outline-variant/25 shadow-xl space-y-4"
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">lock</span>
            {t(locale, "layout.restricted.eyebrow")}
          </span>
          <h1 className="font-headline text-2xl font-extrabold text-on-surface">
            {t(locale, "layout.studioGate.title")}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {viewer
              ? t(locale, "layout.studioGate.scholarNote")
              : t(locale, "layout.studioGate.signInNote")}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {viewer ? (
              <Link
                href="/"
                className="px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface"
              >
                {t(locale, "shell.scholarOs.gate.back")}
              </Link>
            ) : (
              <Link
                href="/auth?next=%2Fstudio"
                className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
              >
                {t(locale, "chrome.signIn")}
              </Link>
            )}
          </div>
        </section>
      </div>
    );
  }

  return <ConsumerShellServer>{children}</ConsumerShellServer>;
}
