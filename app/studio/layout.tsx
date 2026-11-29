import type { Metadata } from "next";
import React from "react";

import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";
import { WorkspaceShell } from "../workspace-shell";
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
 * The `/studio` gate. The edge middleware already rejects unauthenticated requests; this
 * server-side check enforces the author role before any authoring UI is rendered (`ADR-001`).
 */
export default async function StudioLayout({ children }: StudioLayoutProps) {
  const locale = await getLocale();
  const viewer = await getStudioViewer();
  const eyebrow = t(locale, "layout.studio.eyebrow");
  const title = t(locale, "layout.studio.title");

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return (
      <WorkspaceShell eyebrow={eyebrow} title={title}>
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "layout.restricted.eyebrow")}</p>
              <h2>{t(locale, "layout.studioGate.title")}</h2>
            </div>
            <p>
              {viewer
                ? t(locale, "layout.studioGate.scholarNote")
                : t(locale, "layout.studioGate.signInNote")}
            </p>
          </div>
        </section>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell eyebrow={eyebrow} title={title}>
      {children}
    </WorkspaceShell>
  );
}
