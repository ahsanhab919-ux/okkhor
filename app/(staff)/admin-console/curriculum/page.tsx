import { redirect } from "next/navigation";
import React from "react";

import { listCurriculumUnits } from "@/src/modules/curriculum/application/curriculum-service";
import { CurriculumConsole } from "@/src/modules/curriculum/ui/curriculum-console";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The console's curriculum surface (`/admin-console/curriculum`), the surviving-console port of the
 * retired `/admin/curriculum`. It reuses the `CurriculumConsole` island (create a draft unit, then
 * publish / move to draft) under a Tailwind console header.
 */
export default async function AdminConsoleCurriculumPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "curriculum-editor")) {
    redirect("/admin-console");
  }

  const units = await listCurriculumUnits({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });
  const published = units.filter((unit) => unit.status === "published").length;
  const drafts = units.length - published;

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Administration
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Curriculum Control
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Curate the class-level syllabus and publish units to the archive. Every figure is counted
            from the curriculum record.
          </p>
        </div>
        <div className="flex items-center gap-3 self-start md:self-auto">
          <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface">
            {published} published
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface-variant">
            {drafts} drafts
          </span>
        </div>
      </div>

      <CurriculumConsole units={units} />
    </>
  );
}
