import { redirect } from "next/navigation";
import {
  AdminCommunityReportsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-community-screens";
import { listModerationReports } from "@/src/modules/community/application/community-service";
import { canModerateCommunity } from "@/src/modules/community/domain/community-authorization";

import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

function excerpt(body: string) {
  return body.length > 180 ? `${body.slice(0, 180).trimEnd()}…` : body;
}

/**
 * The console's report queue (`/admin-console/community/reports`), the surviving-console port of
 * the retired `/admin/community/reports`. The reporter is named here — a moderator-only surface
 * (`member-reporting-slice.md` §7).
 */
export default async function AdminConsoleCommunityReportsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!canModerateCommunity(viewer.claims)) {
    redirect("/admin-console");
  }

  const entries = await listModerationReports(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    { limit: 50 },
  );

  return (
    <AdminCommunityReportsConsoleScreen
      initialEntries={entries.map(({ report, thread, reply }) => ({
        reportId: report.id,
        reason: report.reason,
        targetKind: reply ? "reply" : "thread",
        threadId: thread.id,
        threadTitle: thread.title,
        content: excerpt(reply ? reply.body : thread.body),
        detail: report.detail,
        reporterId: report.reporterId,
        createdAt: report.createdAt,
        targetId: reply ? reply.id : thread.id,
        moderationState: reply ? reply.moderationState : thread.moderationState,
        locked: thread.locked,
      }))}
    />
  );
}
