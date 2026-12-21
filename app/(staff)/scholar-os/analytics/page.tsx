import { countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import type { AnalyticsEventName } from "@/src/modules/analytics/domain/analytics-types";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { listEpisodesByResearchItemIds } from "@/src/modules/episodes/application/episode-service";
import { ScholarOsAnalyticsScreen } from "@/src/modules/experience/ui/scholar-os/analytics-screen";
import type {
  ScholarOsAnalyticsCohort,
  ScholarOsAnalyticsFunnelRow,
  ScholarOsAnalyticsFunnelStage,
  ScholarOsAnalyticsIncome,
  ScholarOsAnalyticsLiveMetrics,
  ScholarOsAnalyticsRange,
  ScholarOsAnalyticsRangeMetrics,
  ScholarOsAnalyticsVideoRow,
} from "@/src/modules/experience/ui/scholar-os/types";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { sumScholarEarningsByStatus } from "@/src/modules/payments/application/payment-service";
import { formatTaka } from "@/src/modules/payments/ui/payment-format";
import {
  listWatchRetentionCohorts,
  summarizeWatchRange,
} from "@/src/modules/watch-progress/application/watch-progress-service";
import type { WatchBucketUnit } from "@/src/modules/watch-progress/domain/watch-progress-types";

import { getLocale } from "../../../i18n-cookie";
import { getSettingsViewer } from "../../../settings-session";

import { analyticsLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/** The window length and bucket granularity behind each range preset (`RANGE_PRESETS`). */
const RANGE_WINDOWS: Record<ScholarOsAnalyticsRange, { days: number; bucket: WatchBucketUnit }> = {
  "7d": { days: 7, bucket: "day" },
  "30d": { days: 30, bucket: "week" },
  quarter: { days: 90, bucket: "month" },
};

/** The commerce-funnel stage → the `analytics_events` name that tallies it. */
const FUNNEL_EVENT_BY_STAGE: Record<ScholarOsAnalyticsFunnelStage, AnalyticsEventName> = {
  sample: "sample_start",
  checkout: "checkout_start",
  purchase: "checkout_success",
  playback: "first_paid_playback",
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Rolls the creator's own watch telemetry and commerce funnel up for all three range presets. Every
 * read is scoped to `episodeIds` — the episodes linked to the titles this scholar published — so a
 * range never mixes in platform-wide activity.
 */
async function loadAnalyticsRanges(
  episodeIds: string[],
): Promise<Record<ScholarOsAnalyticsRange, ScholarOsAnalyticsRangeMetrics>> {
  const now = Date.now();
  const until = new Date(now).toISOString();
  const entries = await Promise.all(
    (Object.keys(RANGE_WINDOWS) as ScholarOsAnalyticsRange[]).map(async (key) => {
      const { days, bucket } = RANGE_WINDOWS[key];
      const since = new Date(now - days * DAY_MS).toISOString();
      const [summary, eventCounts] = await Promise.all([
        summarizeWatchRange({ since, bucket, episodeIds }),
        countEventsByName({ since, until, episodeIds }),
      ]);

      const countsByName = new Map(eventCounts.map((entry) => [entry.name, entry.count]));
      const funnel: ScholarOsAnalyticsFunnelRow[] = (
        Object.keys(FUNNEL_EVENT_BY_STAGE) as ScholarOsAnalyticsFunnelStage[]
      ).map((stage) => ({ stage, count: countsByName.get(FUNNEL_EVENT_BY_STAGE[stage]) ?? 0 }));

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
        funnel,
      };

      return [key, metrics] as const;
    }),
  );

  return Object.fromEntries(entries) as Record<ScholarOsAnalyticsRange, ScholarOsAnalyticsRangeMetrics>;
}

/**
 * The creator-scoped Analytics workspace (`ADR-010` rollout step 5). Every read is narrowed to the
 * scholar's own channel — the episodes linked to the titles they authored and the revenue attributed
 * to them — never a platform-wide rollup, matching the "YouTube Studio" model. All module imports
 * stay server-side and every value crosses the client boundary as a plain string (`ADR-002`).
 */
export default async function AnalyticsScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const episodeActor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };

  const scopedItems = await listContentItems(actor);
  const researchItemIds = scopedItems.map((item) => item.id);
  const episodes =
    researchItemIds.length > 0
      ? await listEpisodesByResearchItemIds(episodeActor, researchItemIds)
      : [];
  const episodeIds = episodes.map((episode) => episode.id);

  const [ranges, cohortRecords, revenueTotals] = await Promise.all([
    loadAnalyticsRanges(episodeIds),
    listWatchRetentionCohorts({ episodeIds }),
    sumScholarEarningsByStatus(actor, viewer.user.id),
  ]);

  const cohorts: ScholarOsAnalyticsCohort[] = cohortRecords.map((cohort) => ({
    weekStart: cohort.weekStart,
    users: cohort.users,
    retention: cohort.retention,
  }));

  const videos: ScholarOsAnalyticsVideoRow[] = [...episodes]
    .sort((a, b) => {
      const left = a.publishedAt ?? a.updatedAt;
      const right = b.publishedAt ?? b.updatedAt;

      return left === right ? 0 : left < right ? 1 : -1;
    })
    .map((episode) => ({
      id: episode.id,
      title: episode.title,
      status: episode.status,
      publishedAt: episode.publishedAt,
      href: episode.status === "published" ? `/archive/${episode.researchItemId}` : undefined,
    }));

  const totalsByStatus = new Map(revenueTotals.map((row) => [row.status, row.total]));
  const settled = totalsByStatus.get("settled") ?? 0;
  const pending = revenueTotals.reduce(
    (sum, row) => (row.status === "settled" ? sum : sum + row.total),
    0,
  );
  const entryCount = revenueTotals.reduce((sum, row) => sum + row.count, 0);

  const income: ScholarOsAnalyticsIncome = {
    settled: formatTaka(settled, locale),
    pending: formatTaka(pending, locale),
    lifetime: formatTaka(settled + pending, locale),
    entryCount,
  };

  const liveMetrics: ScholarOsAnalyticsLiveMetrics = {
    publishedCount: scopedItems.filter((item) => item.status === "published").length,
    inReviewCount: scopedItems.filter(
      (item) => item.status === "submitted" || item.status === "under_review",
    ).length,
    draftCount: scopedItems.filter(
      (item) => item.status === "draft" || item.status === "changes_requested",
    ).length,
    videoCount: episodes.length,
    videos,
    income,
    ranges,
    cohorts,
  };

  return <ScholarOsAnalyticsScreen labels={analyticsLabels(locale)} liveMetrics={liveMetrics} />;
}
