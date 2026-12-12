import { redirect } from "next/navigation";
import { listModerationReports } from "@/src/modules/community/application/community-service";
import { listItemsForReview } from "@/src/modules/content/application/content-service";
import { AdminOverviewConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { listBatches } from "@/src/modules/media/application/media-service";
import { getReadinessView } from "@/src/modules/operational-calendar/application/calendar-service";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";
import { listAdminTasks } from "@/src/modules/tasks/application/task-service";
import { listApplicationsForReview } from "@/src/modules/verification/application/verification-service";

import { getSettingsViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleOverviewPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [members, applications, items, reports, batches, revenue, tasks, readiness] =
    await Promise.all([
      listMembers(actor),
      listApplicationsForReview(actor),
      listItemsForReview(actor),
      listModerationReports(actor, { status: "open" }),
      listBatches(actor),
      listRevenueEntries(actor),
      listAdminTasks(actor),
      getReadinessView(actor),
    ]);

  let settledRevenueBdt = 0;
  let pendingRevenueBdt = 0;

  for (const entry of revenue) {
    if (entry.status === "settled") settledRevenueBdt += entry.amount;
    else pendingRevenueBdt += entry.amount;
  }

  return (
    <AdminOverviewConsoleScreen
      metrics={{
        totalUsers: members.length,
        verifiedScholars: members.filter((m) => m.roles.includes("scholar")).length,
        pendingVerifications: applications.filter((a) => a.status === "submitted").length,
        pendingContentReviews: items.filter(
          (i) => i.status === "submitted" || i.status === "under_review",
        ).length,
        publishedItems: items.filter((i) => i.status === "published").length,
        openReports: reports.length,
        mediaBatches: batches.length,
        settledRevenueBdt,
        pendingRevenueBdt,
        openTasks: tasks.filter((t) => t.status !== "done").length,
        readinessEvents: readiness.length,
      }}
    />
  );
}
