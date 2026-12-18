import { redirect } from "next/navigation";
import { buildActivationMetrics, buildQoeMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { countItemsByStatus, listItemTagCounts } from "@/src/modules/content/application/content-service";
import {
  AdminAnalyticsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-ops-screens";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { countApplicationsByStatus } from "@/src/modules/verification/application/verification-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

const ROLLING_WINDOW_DAYS = 30;
const MS_PER_DAY = 86_400_000;

export default async function AdminConsoleAnalyticsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "analytics-viewer")) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const until = new Date();
  const since = new Date(until.getTime() - ROLLING_WINDOW_DAYS * MS_PER_DAY);
  const window = { since: since.toISOString(), until: until.toISOString() };
  const [statusCounts, tagCounts, categories, verificationCounts, metrics, qoe] = await Promise.all([
    hasScope(viewer.claims, "content-review") ? countItemsByStatus(actor) : Promise.resolve([]),
    hasScope(viewer.claims, "content-review") ? listItemTagCounts(actor) : Promise.resolve([]),
    listDistinctCategories(),
    hasScope(viewer.claims, "scholar-review") ? countApplicationsByStatus(actor) : Promise.resolve([]),
    buildActivationMetrics(window),
    buildQoeMetrics(window),
  ]);

  return (
    <AdminAnalyticsConsoleScreen
      activationFunnel={metrics.funnel}
      eventCounts={metrics.events}
      sessionCount={metrics.sessions}
      qoe={qoe.lanes}
      communityCategories={categories.map((c) => ({ category: c.category, count: c.count }))}
      contentByStatus={statusCounts.map((row) => ({ label: row.status, count: row.count }))}
      topTags={tagCounts.slice(0, 12).map((row) => ({ tag: row.tag, count: row.count }))}
      verificationByStatus={verificationCounts.map((row) => ({ label: row.status, count: row.count }))}
    />
  );
}
