import { listThreads } from "@/src/modules/community/application/community-service";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { ScholarOsAnalyticsScreen } from "@/src/modules/experience/ui/scholar-os";
import { listSessions } from "@/src/modules/sessions/application/session-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

import { analyticsLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Analytics workspace screen (`ADR-010` rollout step 5). Resolves live archive telemetry from
 * real `okkhor` domain services alongside localized copy, keeping all module imports server-side
 * (`ADR-002`).
 */
export default async function AnalyticsScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return null;
  }

  const [allItems, threads, sessions] = await Promise.all([
    listContentItems(),
    listThreads({ limit: 50 }),
    listSessions({ limit: 50 }),
  ]);

  const isAdmin = viewer.user.roles.includes("admin");
  const scopedItems = isAdmin
    ? allItems
    : allItems.filter((item) => item.authorId === viewer.user.id || item.status === "published");

  const tagCounts = new Map<string, number>();

  for (const item of scopedItems) {
    for (const tag of item.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count]) => ({ tag, count }));

  const liveMetrics = {
    publishedCount: scopedItems.filter((item) => item.status === "published").length,
    inReviewCount: scopedItems.filter(
      (item) => item.status === "submitted" || item.status === "under_review",
    ).length,
    draftCount: scopedItems.filter(
      (item) => item.status === "draft" || item.status === "changes_requested",
    ).length,
    threadCount: threads.threads.length,
    sessionCount: sessions.length,
    topTags,
  };

  return <ScholarOsAnalyticsScreen labels={analyticsLabels(locale)} liveMetrics={liveMetrics} />;
}
