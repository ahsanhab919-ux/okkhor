import { redirect } from "next/navigation";
import React from "react";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listVideoProductions } from "@/src/modules/video/application/video-service";
import { VideoStudioConsole } from "@/src/modules/video/ui/video-studio-console";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The console's video studio (`/admin-console/video`), the surviving-console port of the retired
 * `/admin/video`. It reuses the `VideoStudioConsole` island (compose a production, then advance it
 * queued → in production → published) under a Tailwind console header.
 */
export default async function AdminConsoleVideoPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "media-manager")) {
    redirect("/admin-console");
  }

  const productions = await listVideoProductions({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });
  const inProduction = productions.filter(
    (production) => production.status === "in_production",
  ).length;
  const published = productions.filter((production) => production.status === "published").length;

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Administration
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Video Studio
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Compose a video production and track it from queued through in production to published.
            Every figure is counted from the production record.
          </p>
        </div>
        <div className="flex items-center gap-3 self-start md:self-auto">
          <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface">
            {inProduction} in production
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-surface-container border border-outline-variant/25 text-xs font-semibold text-on-surface-variant">
            {published} published
          </span>
        </div>
      </div>

      <VideoStudioConsole productions={productions} />
    </>
  );
}
