import { redirect } from "next/navigation";
import React from "react";

import {
  countCurriculumUnitsByStatus,
  listCurriculumUnits,
} from "@/src/modules/curriculum/application/curriculum-service";
import { CurriculumConsole } from "@/src/modules/curriculum/ui/curriculum-console";
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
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

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [units, statusCounts] = await Promise.all([
    listCurriculumUnits(actor),
    countCurriculumUnitsByStatus(actor),
  ]);
  const statusMap = new Map(statusCounts.map((row) => [row.status, row.count]));
  const published = statusMap.get("published") ?? 0;
  const drafts = statusMap.get("draft") ?? 0;

  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Administration"
        title="Curriculum Control"
        lead="Curate the class-level syllabus and publish units to the archive. Every figure is counted from the curriculum record."
        actions={
          <>
            <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface">
              {published} published
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface-variant">
              {drafts} drafts
            </span>
          </>
        }
      />

      <CurriculumConsole units={units} />
    </>
  );
}
