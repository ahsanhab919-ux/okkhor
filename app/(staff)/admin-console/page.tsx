import { redirect } from "next/navigation";
import { listModerationReports } from "@/src/modules/community/application/community-service";
import { countItemsByStatus } from "@/src/modules/content/application/content-service";
import {
  AdminOverviewConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-overview-screen";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listBatches } from "@/src/modules/media/application/media-service";
import { countCalendarEvents } from "@/src/modules/operational-calendar/application/calendar-service";
import { sumRevenueByStatus } from "@/src/modules/payments/application/payment-service";
import { listAdminTasks } from "@/src/modules/tasks/application/task-service";
import { countApplicationsByStatus } from "@/src/modules/verification/application/verification-service";

import { getStaffViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleOverviewPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  // Every staff member reaches this page, so each section is fetched only when its own predicate
  // holds â€” otherwise the whole Promise.all would reject and the console would 500 for a scoped
  // admin (spec Â§8: an admin with zero scopes lands on an empty console, not an error).
  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const can = {
    scholarReview: hasScope(viewer.claims, "scholar-review"),
    contentReview: hasScope(viewer.claims, "content-review"),
    moderation: hasScope(viewer.claims, "moderation"),
    media: hasScope(viewer.claims, "media-manager"),
    finance: hasScope(viewer.claims, "finance"),
    tasks: hasScope(viewer.claims, "task-manager"),
  };

  const [
    members,
    applicationCounts,
    contentStatusCounts,
    reports,
    batches,
    revenueTotals,
    tasks,
    readinessEventCount,
  ] = await Promise.all([
    listMembers(actor),
    can.scholarReview ? countApplicationsByStatus(actor) : Promise.resolve([]),
    can.contentReview ? countItemsByStatus(actor) : Promise.resolve([]),
    can.moderation ? listModerationReports(actor, { status: "open" }) : Promise.resolve([]),
    can.media ? listBatches(actor) : Promise.resolve([]),
    can.finance ? sumRevenueByStatus(actor) : Promise.resolve([]),
    can.tasks ? listAdminTasks(actor) : Promise.resolve([]),
    countCalendarEvents(),
  ]);

  const contentStatus = new Map(contentStatusCounts.map((row) => [row.status, row.count]));
  const verificationStatus = new Map(applicationCounts.map((row) => [row.status, row.count]));
  const revenueByStatus = new Map(revenueTotals.map((row) => [row.status, row.total]));

  return (
    <AdminOverviewConsoleScreen
      metrics={{
        totalUsers: members.length,
        verifiedScholars: members.filter((m) => m.roles.includes("scholar")).length,
        pendingVerifications: verificationStatus.get("submitted") ?? 0,
        pendingContentReviews:
          (contentStatus.get("submitted") ?? 0) + (contentStatus.get("under_review") ?? 0),
        publishedItems: contentStatus.get("published") ?? 0,
        openReports: reports.length,
        mediaBatches: batches.length,
        settledRevenueBdt: revenueByStatus.get("settled") ?? 0,
        pendingRevenueBdt: revenueByStatus.get("pending") ?? 0,
        openTasks: tasks.filter((t) => t.status !== "done").length,
        readinessEvents: readinessEventCount,
      }}
    />
  );
}
