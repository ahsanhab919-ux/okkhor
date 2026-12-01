import { listThreads } from "@/src/modules/community/application/community-service";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { ScholarOsAnalyticsScreen } from "@/src/modules/experience/ui/scholar-os";
import type {
  ScholarOsAnalyticsCohort,
  ScholarOsAnalyticsRange,
  ScholarOsAnalyticsRangeMetrics,
} from "@/src/modules/experience/ui/scholar-os/types";
import { listSessions } from "@/src/modules/sessions/application/session-service";
import {
  listWatchRetentionCohorts,
  summarizeWatchRange,
} from "@/src/modules/watch-progress/application/watch-progress-service";
import type { WatchBucketUnit } from "@/src/modules/watch-progress/domain/watch-progress-types";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

import { analyticsLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/** The window length and bucket granularity behind each range preset (`RANGE_PRESETS`). */
const RANGE_WINDOWS: Record<ScholarOsAnalyticsRange, { days: number; bucket: WatchBucketUnit }> = {
  "7d": { days: 7, bucket: "day" },
  "30d": { days: 30, bucket: "week" },
  quarter: { days: 90, bucket: "month" },
};

/** Rolls the watch telemetry up for all three range presets in one pass. */
async function loadAnalyticsRanges(): Promise<
  Record<ScholarOsAnalyticsRange, ScholarOsAnalyticsRangeMetrics>
> {
  const now = Date.now();
  const entries = await Promise.all(
    (Object.keys(RANGE_WINDOWS) as ScholarOsAnalyticsRange[]).map(async (key) => {
      const { days, bucket } = RANGE_WINDOWS[key];
      const since = new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
      const summary = await summarizeWatchRange({ since, bucket });

      const metrics: ScholarOsAnalyticsRangeMetrics = {
        watchTimeSeconds: summary.watchSeconds,
        totalRecords: summary.totalRecords,
        completionRate:
          summary.totalRecords > 0
            ? Math.round((summary.completedRecords / summary.totalRecords) * 1000) / 10
            : 0,
        activeUsers: summary.activeUsers,
        series: summary.series.map((point) => ({
          bucket: point.bucket,
          records: point.records,
          completions: point.completions,
        })),
      };

      return [key, metrics] as const;
    }),
  );

  return Object.fromEntries(entries) as Record<ScholarOsAnalyticsRange, ScholarOsAnalyticsRangeMetrics>;
}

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

  const [allItems, threads, sessions, ranges, cohortRecords] = await Promise.all([
    listContentItems(),
    listThreads({ limit: 50 }),
    listSessions({ limit: 50 }),
    loadAnalyticsRanges(),
    listWatchRetentionCohorts(),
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

  const cohorts: ScholarOsAnalyticsCohort[] = cohortRecords.map((cohort) => ({
    weekStart: cohort.weekStart,
    users: cohort.users,
    retention: cohort.retention,
  }));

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
    ranges,
    cohorts,
  };

  return <ScholarOsAnalyticsScreen labels={analyticsLabels(locale)} liveMetrics={liveMetrics} />;
}
