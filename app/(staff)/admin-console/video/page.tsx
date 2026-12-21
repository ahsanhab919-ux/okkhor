import { redirect } from "next/navigation";
import React from "react";

import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import {
  countVideoProductionsByStatus,
  listVideoProductions,
} from "@/src/modules/video/application/video-service";
import { VideoStudioConsole } from "@/src/modules/video/ui/video-studio-console";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The console's video studio (`/admin-console/video`), the surviving-console port of the retired
 * `/admin/video`. It reuses the `VideoStudioConsole` island (compose a production, then advance it
 * queued â†’ in production â†’ published) under a Tailwind console header.
 */
export default async function AdminConsoleVideoPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "media-manager")) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [productions, statusCounts] = await Promise.all([
    listVideoProductions(actor),
    countVideoProductionsByStatus(actor),
  ]);
  const statusMap = new Map(statusCounts.map((row) => [row.status, row.count]));
  const inProduction = statusMap.get("in_production") ?? 0;
  const published = statusMap.get("published") ?? 0;

  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Administration"
        title="Video Studio"
        lead="Compose a video production and track it from queued through in production to published. Every figure is counted from the production record."
        actions={
          <>
            <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface">
              {inProduction} in production
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface-variant">
              {published} published
            </span>
          </>
        }
      />

      <VideoStudioConsole productions={productions} />
    </>
  );
}
