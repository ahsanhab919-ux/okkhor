import type { Metadata } from "next";
import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";
import { canManageMedia } from "@/src/modules/media/domain/media-authorization";

import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bulk Upload & Ingestion | Okkhor",
  description: "Upload multiple resources and map their metadata before publishing the batch.",
};

type AdminUploadLayoutProps = {
  children: React.ReactNode;
};

/**
 * The `/admin/upload` gate. The edge middleware rejects unauthenticated requests; this server-side
 * check enforces the `admin` ingestion capability before any ingestion UI is rendered (`ADR-001`).
 */
export default async function AdminUploadLayout({ children }: AdminUploadLayoutProps) {
  const viewer = await getCommunityViewer();

  if (!viewer || !canManageMedia(viewer.user.roles)) {
    return (
      <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Bulk Upload & Ingestion">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can ingest media."
                : "Sign in with an administrator account to ingest media."}
            </p>
          </div>
        </section>
      </ProtectedWorkspaceShell>
    );
  }

  return (
    <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Bulk Upload & Ingestion">
      {children}
    </ProtectedWorkspaceShell>
  );
}
