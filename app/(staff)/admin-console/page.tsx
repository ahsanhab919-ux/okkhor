import { redirect } from "next/navigation";
import { listModerationReports } from "@/src/modules/community/application/community-service";
import { listItemsForReview } from "@/src/modules/content/application/content-service";
import { AdminOverviewConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listBatches } from "@/src/modules/media/application/media-service";
import { getReadinessView } from "@/src/modules/operational-calendar/application/calendar-service";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";
import { listAdminTasks } from "@/src/modules/tasks/application/task-service";
import { listApplicationsForReview } from "@/src/modules/verification/application/verification-service";

import { getSettingsViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleOverviewPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  // Every staff member reaches this page, so each section is fetched only when its own predicate
  // holds — otherwise the whole Promise.all would reject and the console would 500 for a scoped
  // admin (spec §8: an admin with zero scopes lands on an empty console, not an error).
  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const can = {
    scholarReview: hasScope(viewer.claims, "scholar-review"),
    contentReview: hasScope(viewer.claims, "content-review"),
    moderation: hasScope(viewer.claims, "moderation"),
    media: hasScope(viewer.claims, "media-manager"),
    finance: hasScope(viewer.claims, "finance"),
    tasks: hasScope(viewer.claims, "task-manager"),
  };

  const [members, applications, items, reports, batches, entries, tasks, readiness] = await Promise.all([
    listMembers(actor),
    can.scholarReview ? listApplicationsForReview(actor) : Promise.resolve([]),
    can.contentReview ? listItemsForReview(actor) : Promise.resolve([]),
    can.moderation ? listModerationReports(actor, { status: "open" }) : Promise.resolve([]),
    can.media ? listBatches(actor) : Promise.resolve([]),
    can.finance ? listRevenueEntries(actor) : Promise.resolve([]),
    can.tasks ? listAdminTasks(actor) : Promise.resolve([]),
    getReadinessView(actor),
  ]);

  let settledRevenueBdt = 0;
  let pendingRevenueBdt = 0;

  for (const entry of entries) {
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
