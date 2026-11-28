import type { Metadata } from "next";
import React from "react";

import { canReviewContent } from "@/src/modules/content/domain/content-authorization";
import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";

import { getCommunityViewer } from "../../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Submission Review | Okkhor",
  description: "Review submitted research items and publish them or request changes.",
};

type AdminContentReviewLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/admin/content/review` gate. The edge middleware rejects unauthenticated requests; this
 * server-side check enforces the `admin` review capability before any review UI is rendered
 * (`ADR-001`).
 */
export default async function AdminContentReviewLayout({ children }: AdminContentReviewLayoutProps) {
  const viewer = await getCommunityViewer();

  if (!viewer || !canReviewContent(viewer.user.roles)) {
    return (
      <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Submission Review">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can review submitted research items."
                : "Sign in with an administrator account to review submissions."}
            </p>
          </div>
        </section>
      </ProtectedWorkspaceShell>
    );
  }

  return (
    <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Submission Review">
      {children}
    </ProtectedWorkspaceShell>
  );
}
