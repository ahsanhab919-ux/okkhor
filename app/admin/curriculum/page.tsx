import type { Metadata } from "next";
import React from "react";

import { listCurriculumUnits } from "@/src/modules/curriculum/application/curriculum-service";
import { canCurate } from "@/src/modules/curriculum/domain/curriculum-authorization";
import { CurriculumConsole } from "@/src/modules/curriculum/ui/curriculum-console";
import { ProtectedWorkspaceShell } from "@/src/modules/identity/ui/protected-workspace-shell";

import { getCurriculumViewer } from "../../curriculum-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Curriculum Control | Okkhor",
  description: "Curate the class-level syllabus and publish units to the archive.",
};

/**
 * The `/admin/curriculum` console — the Stitch "Curriculum Control" screen. It is a leaf route with
 * its own `ProtectedWorkspaceShell` (like `/admin` and `/admin/scholars`) and enforces the `admin`
 * role server-side. Each figure is counted from the curriculum record; the Stitch design's enrolment
 * charts and per-subject heatmaps have no backing here and are deliberately omitted (`ADR-001`).
 */
export default async function AdminCurriculumPage() {
  const viewer = await getCurriculumViewer();

  if (!viewer || !canCurate(viewer.user.roles)) {
    return (
      <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Curriculum Control">
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">Restricted</p>
              <h2>Administrator access required</h2>
            </div>
            <p>
              {viewer
                ? "Only administrators can curate the curriculum."
                : "Sign in with an administrator account to curate the curriculum."}
            </p>
          </div>
        </section>
      </ProtectedWorkspaceShell>
    );
  }

  const units = await listCurriculumUnits(viewer.actor);
  const published = units.filter((unit) => unit.status === "published").length;
  const drafts = units.length - published;

  return (
    <ProtectedWorkspaceShell eyebrow="ADMINISTRATION" title="Curriculum Control">
      <section className="content-band">
        <header className="page-hero">
          <div>
            <p className="eyebrow eyebrow--blue">Administration</p>
            <h1 className="page-hero__title">Curriculum Control</h1>
            <p className="page-hero__lead">
              Curate the class-level syllabus and publish units to the archive. Every figure is counted
              from the curriculum record.
            </p>
          </div>
          <div className="page-hero__actions">
            <span className="page-hero__count">
              <strong>{published}</strong>
              <span>Published</span>
            </span>
            <span className="page-hero__count">
              <strong>{drafts}</strong>
              <span>Drafts</span>
            </span>
          </div>
        </header>

        <CurriculumConsole units={units} />
      </section>
    </ProtectedWorkspaceShell>
  );
}
