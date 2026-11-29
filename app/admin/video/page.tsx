import type { Metadata } from "next";
import React from "react";

import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";
import { listVideoProductions } from "@/src/modules/video/application/video-service";
import { canManageVideo } from "@/src/modules/video/domain/video-authorization";
import { VideoStudioConsole } from "@/src/modules/video/ui/video-studio-console";

import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Video Studio | Okkhor",
  description: "Compose video productions and track them through production.",
};

/**
 * The `/admin/video` console — the Stitch "AI Video Studio" screen. It is a leaf route with its own
 * `ProtectedWorkspaceShell` (like `/admin` and `/admin/payments`) and enforces the `admin` role
 * server-side. The platform has no encoder, no generation provider, and no video output, so the
 * Stitch screen's generation and playback elements have no backing and are deliberately omitted
 * (`ADR-001`); this surface is a production tracker that records and tracks planned productions.
 */
export default async function AdminVideoPage() {
  const viewer = await getCommunityViewer();

  if (!viewer || !canManageVideo(viewer.user.roles)) {
    return (
      <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Video Studio">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can manage video productions."
                : "Sign in with an administrator account to manage video productions."}
            </p>
          </div>
        </section>
      </ProtectedWorkspaceShell>
    );
  }

  const productions = await listVideoProductions(viewer.actor);
  const inProduction = productions.filter((production) => production.status === "in_production").length;
  const published = productions.filter((production) => production.status === "published").length;

  return (
    <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Video Studio">
      <section className="content-band">
        <header className="page-hero">
          <div>
            <p className="eyebrow eyebrow--blue">Administration</p>
            <h1 className="page-hero__title">Video Studio</h1>
            <p className="page-hero__lead">
              Compose a video production and track it from queued through in production to published.
              Every figure is counted from the production record.
            </p>
          </div>
          <div className="page-hero__actions">
            <span className="page-hero__count">
              <strong>{inProduction}</strong>
              <span>In production</span>
            </span>
            <span className="page-hero__count">
              <strong>{published}</strong>
              <span>Published</span>
            </span>
          </div>
        </header>

        <VideoStudioConsole productions={productions} />
      </section>
    </ProtectedWorkspaceShell>
  );
}
