import { redirect } from "next/navigation";
import { buildActivationMetrics, buildQoeMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { listItemsForReview } from "@/src/modules/content/application/content-service";
import { AdminAnalyticsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { listApplicationsForReview } from "@/src/modules/verification/application/verification-service";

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
  const [items, categories, applications, metrics, qoe] = await Promise.all([
    hasScope(viewer.claims, "content-review") ? listItemsForReview(actor) : Promise.resolve([]),
    listDistinctCategories(),
    hasScope(viewer.claims, "scholar-review") ? listApplicationsForReview(actor) : Promise.resolve([]),
    buildActivationMetrics(window),
    buildQoeMetrics(window),
  ]);

  const statusMap = new Map<string, number>();
  const tagMap = new Map<string, number>();

  for (const item of items) {
    statusMap.set(item.status, (statusMap.get(item.status) ?? 0) + 1);
    for (const tag of item.tags) {
      tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    }
  }

  const verMap = new Map<string, number>();
  for (const app of applications) {
    verMap.set(app.status, (verMap.get(app.status) ?? 0) + 1);
  }

  return (
    <AdminAnalyticsConsoleScreen
      activationFunnel={metrics.funnel}
      eventCounts={metrics.events}
      sessionCount={metrics.sessions}
      qoe={qoe.lanes}
      communityCategories={categories.map((c) => ({ category: c.category, count: c.count }))}
      contentByStatus={Array.from(statusMap.entries()).map(([label, count]) => ({ label, count }))}
      topTags={Array.from(tagMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([tag, count]) => ({ tag, count }))}
      verificationByStatus={Array.from(verMap.entries()).map(([label, count]) => ({ label, count }))}
    />
  );
}
