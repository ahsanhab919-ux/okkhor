"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { downloadAnalyticsReportCsv } from "./analytics-report";
import { useScholarOsChrome } from "./scholar-os-chrome";
import type {
  ScholarOsAnalyticsFunnelStage,
  ScholarOsAnalyticsLabels,
  ScholarOsAnalyticsLiveMetrics,
  ScholarOsAnalyticsRange,
  ScholarOsAnalyticsRangeMetrics,
} from "./types";

/**
 * The creator-scoped Analytics dashboard — a YouTube-Studio-style view of the scholar's own
 * published videos and their channel income, never a platform-wide rollup. It replaces the
 * okhor-new `ScholarAnalyticsDashboardScreen`'s platform reference figures with live, per-creator
 * telemetry.
 *
 * What stays from the port:
 * - copy arrives as plain-string props resolved server-side at the composition root (`ADR-002`);
 * - the shell is supplied by `app/(okhor)/scholar-os/layout.tsx`, so the screen renders its body only;
 * - `AppContext.showToast` becomes the shell's chrome context.
 */

type AnalyticsSeriesPoint = {
  label: string;
  viewsPct: number;
  compPct: number;
  viewsLabel: string;
  compLabel: string;
};

const RANGE_ORDER: ScholarOsAnalyticsRange[] = ["7d", "30d", "quarter"];
const FUNNEL_ORDER: ScholarOsAnalyticsFunnelStage[] = ["sample", "checkout", "purchase", "playback"];

const countFormatter = new Intl.NumberFormat("en-US");
const bucketFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "2-digit",
  timeZone: "UTC",
});
const dayFormatter = new Intl.DateTimeFormat("en-US", { day: "2-digit", timeZone: "UTC" });
const publishedFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  timeZone: "UTC",
});

/** Renders a watched-seconds total with a `k hrs` / `M hrs` shorthand. */
function formatWatchHours(seconds: number): string {
  const hours = seconds / 3600;

  if (hours >= 1_000_000) return `${(hours / 1_000_000).toFixed(2)}M hrs`;
  if (hours >= 1_000) return `${(hours / 1_000).toFixed(1)}k hrs`;

  return `${Math.round(hours)} hrs`;
}

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

/** A short x-axis label for a bucket's opening ISO instant (e.g. `Nov 24`). */
function formatBucketLabel(bucket: string): string {
  const date = new Date(bucket);

  return Number.isNaN(date.getTime()) ? bucket : bucketFormatter.format(date);
}

/** A `Nov 24 - 30` label for a cohort's opening week (Monday through Sunday). */
function formatCohortLabel(weekStart: string): string {
  const start = new Date(weekStart);

  if (Number.isNaN(start.getTime())) return weekStart;

  const end = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000);

  return `${bucketFormatter.format(start)} - ${dayFormatter.format(end)}`;
}

/** A `Nov 24, 2025` label for a video's publish instant, or `undefined` when it has none. */
function formatPublished(iso: string | undefined): string | undefined {
  if (!iso) return undefined;

  const date = new Date(iso);

  return Number.isNaN(date.getTime()) ? undefined : publishedFormatter.format(date);
}

/**
 * Shapes the live watch series into the chart's bar geometry, scaling each bar against the busiest
 * bucket so the tallest reaches the plot top. Returns an empty array when the creator has recorded
 * no telemetry yet, so the island renders its own empty state rather than a fabricated series.
 */
function buildSeriesPoints(
  live: ScholarOsAnalyticsRangeMetrics | undefined,
): AnalyticsSeriesPoint[] {
  if (!live || live.series.length === 0) {
    return [];
  }

  const maxRecords = Math.max(1, ...live.series.map((point) => point.records));
  const maxCompletions = Math.max(1, ...live.series.map((point) => point.completions));

  return live.series.map((point) => ({
    label: formatBucketLabel(point.bucket),
    viewsPct: Math.max(4, Math.round((point.records / maxRecords) * 100)),
    compPct: Math.max(4, Math.round((point.completions / maxCompletions) * 100)),
    viewsLabel: countFormatter.format(point.records),
    compLabel: countFormatter.format(point.completions),
  }));
}

function cohortCellTone(value: number): string {
  if (value >= 95) return "bg-primary text-on-primary-container";
  if (value >= 80) return "bg-primary/65 text-on-primary-container";
  if (value >= 70) return "bg-primary/35 text-on-surface";

  return "bg-primary/15 text-on-surface-variant";
}

const STATUS_TONE: Record<string, string> = {
  published: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  under_review: "bg-tertiary/15 text-tertiary",
  submitted: "bg-tertiary/15 text-tertiary",
  changes_requested: "bg-error/15 text-error",
  draft: "bg-surface-container-high text-on-surface-variant",
};

export function ScholarOsAnalyticsScreen({
  labels,
  liveMetrics,
}: {
  labels: ScholarOsAnalyticsLabels;
  liveMetrics?: ScholarOsAnalyticsLiveMetrics;
}) {
  const router = useRouter();
  const { showToast } = useScholarOsChrome();
  const [range, setRange] = useState<ScholarOsAnalyticsRange>("30d");

  const rangeLabel = labels.rangeLabels[range];
  const live = liveMetrics?.ranges?.[range];
  const noData = labels.noData;

  const hasWatch = Boolean(live && live.totalRecords > 0);
  const seriesPoints = buildSeriesPoints(live);

  const kpiCards = [
    {
      label: labels.kpi.watchTime,
      value: live ? formatWatchHours(live.watchTimeSeconds) : noData,
      icon: "schedule",
    },
    {
      label: labels.kpi.completions,
      value: live ? countFormatter.format(live.totalRecords) : noData,
      icon: "task_alt",
    },
    {
      label: labels.kpi.completionRate,
      value: hasWatch ? formatPercent(live!.completionRate) : noData,
      icon: "percent",
    },
    {
      label: labels.kpi.activeViewers,
      value: live ? countFormatter.format(live.activeUsers) : noData,
      icon: "groups",
    },
  ];

  const cohortRows = (liveMetrics?.cohorts ?? []).map((cohort) => ({
    cohort: formatCohortLabel(cohort.weekStart),
    users: countFormatter.format(cohort.users),
    w1: cohort.retention[0],
    w2: cohort.retention[1],
    w3: cohort.retention[2],
    w4: cohort.retention[3],
  }));

  const funnelRows = live?.funnel ?? [];
  const funnelMax = Math.max(1, ...funnelRows.map((row) => row.count));
  const funnelStages: Record<ScholarOsAnalyticsFunnelStage, string> = {
    sample: labels.funnel.sample,
    checkout: labels.funnel.checkout,
    purchase: labels.funnel.purchase,
    playback: labels.funnel.playback,
  };

  const videos = liveMetrics?.videos ?? [];
  const income = liveMetrics?.income;

  const stripMetrics = [
    { label: labels.counts.published, value: liveMetrics?.publishedCount ?? 0, icon: "verified" },
    { label: labels.counts.videos, value: liveMetrics?.videoCount ?? 0, icon: "video_library" },
    { label: labels.counts.inReview, value: liveMetrics?.inReviewCount ?? 0, icon: "rate_review" },
    { label: labels.counts.drafts, value: liveMetrics?.draftCount ?? 0, icon: "edit_note" },
  ];

  return (
    <>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            {labels.eyebrow}
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            {labels.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{labels.lead}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 rounded-xl bg-surface-container border border-outline-variant/20">
            {RANGE_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  range === key
                    ? "bg-primary text-on-primary-container"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {labels.rangeLabels[key]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              downloadAnalyticsReportCsv({
                rangeLabel,
                kpis: kpiCards.map((kpi) => ({ label: kpi.label, value: kpi.value, delta: "" })),
                series: seriesPoints,
                cohorts: cohortRows,
              });
              showToast(labels.exportedToastTemplate.replace("{range}", rangeLabel), "success");
            }}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 hover:opacity-95 transition-all flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">download</span>
            <span>{labels.exportReport}</span>
          </button>
        </div>
      </div>

      {/* Creator-scope disclaimer: every metric is scoped to the scholar's own channel */}
      <div className="mb-6 px-3.5 py-2 rounded-xl bg-surface-container border border-outline-variant/20 flex items-center justify-between gap-2 text-xs text-on-surface-variant">
        <span>{labels.scopeNote}</span>
        <span className="px-2 py-0.5 rounded-md bg-primary/15 text-primary text-[10px] font-bold uppercase shrink-0">
          {labels.scopeBadge}
        </span>
      </div>

      {/* Creator counts strip */}
      {liveMetrics && (
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6"
          data-testid="scholar-os-live-telemetry"
        >
          {stripMetrics.map((metric) => (
            <div
              key={metric.label}
              className="px-4 py-3 rounded-xl bg-surface-container border border-outline-variant/20 flex items-center justify-between gap-2"
            >
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  {metric.label}
                </div>
                <div className="font-headline text-xl font-extrabold text-on-surface">
                  {metric.value}
                </div>
              </div>
              <span className="material-symbols-outlined text-primary text-lg">{metric.icon}</span>
            </div>
          ))}
        </div>
      )}

      {/* 4 KPI Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {kpi.label}
              </span>
              <div className="w-8 h-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-lg">{kpi.icon}</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-headline text-2xl sm:text-3xl font-extrabold text-on-surface">
                {kpi.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row: 2/3 Engagement Trends + 1/3 Your Videos */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        <section className="xl:col-span-8 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="font-headline font-bold text-base text-on-surface">{labels.trends.title}</h2>
              <p className="text-xs text-on-surface-variant">
                {labels.trends.subtitleTemplate.replace("{range}", rangeLabel)}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-sm bg-primary" />
                {labels.trends.views}
              </span>
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-sm bg-tertiary" />
                {labels.trends.completions}
              </span>
            </div>
          </div>

          {seriesPoints.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-on-surface-variant text-center px-6">
              {labels.trends.empty}
            </div>
          ) : (
            <div className="h-56 flex items-end justify-between gap-3 pt-4">
              {seriesPoints.map((point) => (
                <div key={point.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                  <div className="w-full flex-1 flex items-end justify-center gap-1.5 px-1">
                    <div
                      title={`${point.label} ${labels.trends.views}: ${point.viewsLabel}`}
                      style={{ height: `${point.viewsPct}%` }}
                      className="w-1/2 max-w-[26px] rounded-t-lg bg-primary/80 group-hover:bg-primary transition-all"
                    />
                    <div
                      title={`${point.label} ${labels.trends.completions}: ${point.compLabel}`}
                      style={{ height: `${point.compPct}%` }}
                      className="w-1/2 max-w-[26px] rounded-t-lg bg-tertiary/80 group-hover:bg-tertiary transition-all"
                    />
                  </div>
                  <div className="text-center">
                    <div className="text-[11px] font-bold text-on-surface">{point.label}</div>
                    <div className="text-[10px] text-on-surface-variant">{point.viewsLabel}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Your Videos list */}
        <section className="xl:col-span-4 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-headline font-bold text-base text-on-surface">{labels.videos.title}</h2>
              <p className="text-xs text-on-surface-variant">{labels.videos.subtitle}</p>
            </div>
            <span className="material-symbols-outlined text-primary">video_library</span>
          </div>

          {videos.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-on-surface-variant text-center px-4 py-6">
              {labels.videos.empty}
            </div>
          ) : (
            <ul className="space-y-2.5 overflow-y-auto max-h-72 pr-1">
              {videos.map((video) => {
                const published = formatPublished(video.publishedAt);

                return (
                  <li
                    key={video.id}
                    className="p-3 rounded-xl bg-surface-container-high/55 border border-outline-variant/20"
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <span className="font-semibold text-sm text-on-surface line-clamp-2">
                        {video.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                          STATUS_TONE[video.status] ?? STATUS_TONE.draft
                        }`}
                      >
                        {labels.videos.statusLabels[video.status]}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                      <span>{published ?? "—"}</span>
                      {video.href ? (
                        <button
                          type="button"
                          onClick={() => router.push(video.href!)}
                          className="font-bold text-primary hover:underline"
                        >
                          {labels.videos.open}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Retention Cohorts & Buyer Funnel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 mb-6">
        {/* Retention Cohorts Table */}
        <section className="xl:col-span-7 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-headline font-bold text-base text-on-surface">{labels.cohort.title}</h2>
              <p className="text-xs text-on-surface-variant">{labels.cohort.subtitle}</p>
            </div>
            <span className="text-[11px] font-bold text-primary">{labels.cohort.window}</span>
          </div>

          {cohortRows.length === 0 ? (
            <div className="py-8 text-center text-sm text-on-surface-variant">{noData}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                    <th className="py-2 pr-3 font-bold">{labels.cohort.cohort}</th>
                    <th className="py-2 px-2 font-bold">{labels.cohort.scholars}</th>
                    <th className="py-2 px-1.5 text-center font-bold">{labels.cohort.week1}</th>
                    <th className="py-2 px-1.5 text-center font-bold">{labels.cohort.week2}</th>
                    <th className="py-2 px-1.5 text-center font-bold">{labels.cohort.week3}</th>
                    <th className="py-2 pl-1.5 text-center font-bold">{labels.cohort.week4}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15">
                  {cohortRows.map((row) => (
                    <tr key={row.cohort}>
                      <td className="py-3 pr-3 font-semibold text-on-surface whitespace-nowrap">{row.cohort}</td>
                      <td className="py-3 px-2 font-mono text-on-surface-variant">{row.users}</td>
                      {[row.w1, row.w2, row.w3, row.w4].map((value, index) => (
                        <td key={index} className="py-2 px-1">
                          <div className={`rounded-lg py-2 text-center font-bold ${cohortCellTone(value)}`}>
                            {value}%
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Buyer Funnel */}
        <section className="xl:col-span-5 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-headline font-bold text-base text-on-surface">{labels.funnel.title}</h2>
              <p className="text-xs text-on-surface-variant">{labels.funnel.subtitle}</p>
            </div>
            <span className="material-symbols-outlined text-primary">filter_alt</span>
          </div>

          <div className="space-y-4">
            {FUNNEL_ORDER.map((stage, index) => {
              const row = funnelRows.find((entry) => entry.stage === stage);
              const count = row?.count ?? 0;
              const pct = Math.round((count / funnelMax) * 100);

              return (
                <div key={stage}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-on-surface">
                      {index + 1}. {funnelStages[stage]}
                    </span>
                    <span className="font-headline font-extrabold text-primary">
                      {countFormatter.format(count)}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary to-tertiary transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Channel Income Card */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">account_balance_wallet</span>
            </div>
            <div>
              <h2 className="font-headline font-bold text-sm sm:text-base text-on-surface">
                {labels.income.title}
              </h2>
              <p className="text-xs text-on-surface-variant">
                {income && income.entryCount > 0 ? labels.income.subtitle : labels.income.empty}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.income.settled}
              </div>
              <div className="font-headline text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
                {income?.settled ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.income.pending}
              </div>
              <div className="font-headline text-lg font-extrabold text-on-surface">
                {income?.pending ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.income.lifetime}
              </div>
              <div className="font-headline text-lg font-extrabold text-primary">
                {income?.lifetime ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.income.entries}
              </div>
              <div className="font-headline text-lg font-extrabold text-on-surface">
                {income ? countFormatter.format(income.entryCount) : "—"}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
