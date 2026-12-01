"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { downloadAnalyticsReportCsv } from "./analytics-report";
import { useScholarOsChrome } from "./scholar-os-chrome";
import type {
  ScholarOsAnalyticsLabels,
  ScholarOsAnalyticsLiveMetrics,
  ScholarOsAnalyticsRange,
  ScholarOsAnalyticsRangeMetrics,
  ScholarOsAnalyticsTopicId,
} from "./types";

/**
 * The okhor-new `ScholarAnalyticsDashboardScreen`, ported to the Scholar OS shell. The class strings
 * and mock figures are kept verbatim so the screen renders identically; what changes is the plumbing:
 *
 * - copy arrives as plain-string props resolved server-side at the composition root (`ADR-002`),
 *   rather than being read from the prototype's in-file literals;
 * - the shell is supplied by `app/(okhor)/scholar-os/layout.tsx`, so the screen renders its body only
 *   (the okhor-new screen wrapped itself in `<ScholarOsShell … />`, including a per-screen top search
 *   that this slice drops — see `docs/architecture/scholar-os-analytics-slice.md` §4.1);
 * - `AppContext.navigate('explore')` becomes a `next/navigation` push onto the existing `/search`
 *   route, and `AppContext.showToast` becomes the shell's chrome context.
 */

type AnalyticsSeriesPoint = {
  label: string;
  viewsPct: number;
  compPct: number;
  viewsLabel: string;
  compLabel: string;
};

/** The figures behind each range preset, unchanged from the prototype (`RANGE_PRESETS`). */
const RANGE_PRESETS: Record<
  ScholarOsAnalyticsRange,
  {
    watchTime: string;
    watchDelta: string;
    completionRate: string;
    completionDelta: string;
    churnRate: string;
    churnDelta: string;
    activeEngagement: string;
    activeDelta: string;
    series: AnalyticsSeriesPoint[];
  }
> = {
  "7d": {
    watchTime: "112.6k hrs",
    watchDelta: "+9.4%",
    completionRate: "70.4%",
    completionDelta: "+2.1%",
    churnRate: "2.1%",
    churnDelta: "-0.5%",
    activeEngagement: "11,920",
    activeDelta: "+14%",
    series: [
      { label: "Mon", viewsPct: 58, compPct: 40, viewsLabel: "16.4k", compLabel: "11.3k" },
      { label: "Tue", viewsPct: 72, compPct: 51, viewsLabel: "19.8k", compLabel: "13.9k" },
      { label: "Wed", viewsPct: 65, compPct: 46, viewsLabel: "18.1k", compLabel: "12.6k" },
      { label: "Thu", viewsPct: 84, compPct: 61, viewsLabel: "23.2k", compLabel: "16.5k" },
      { label: "Fri", viewsPct: 79, compPct: 56, viewsLabel: "21.7k", compLabel: "15.2k" },
      { label: "Sat", viewsPct: 91, compPct: 67, viewsLabel: "25.1k", compLabel: "18.4k" },
      { label: "Sun", viewsPct: 96, compPct: 71, viewsLabel: "26.4k", compLabel: "19.1k" },
    ],
  },
  "30d": {
    watchTime: "482.4k hrs",
    watchDelta: "+12.5%",
    completionRate: "68.2%",
    completionDelta: "+3.2%",
    churnRate: "2.4%",
    churnDelta: "-0.8%",
    activeEngagement: "12,842",
    activeDelta: "+18%",
    series: [
      { label: "W1", viewsPct: 62, compPct: 42, viewsLabel: "98k", compLabel: "66k" },
      { label: "W2", viewsPct: 74, compPct: 50, viewsLabel: "114k", compLabel: "77k" },
      { label: "W3", viewsPct: 70, compPct: 49, viewsLabel: "108k", compLabel: "74k" },
      { label: "W4", viewsPct: 86, compPct: 60, viewsLabel: "132k", compLabel: "91k" },
      { label: "W5", viewsPct: 82, compPct: 58, viewsLabel: "126k", compLabel: "87k" },
      { label: "W6", viewsPct: 93, compPct: 65, viewsLabel: "142k", compLabel: "99k" },
      { label: "Now", viewsPct: 100, compPct: 72, viewsLabel: "154k", compLabel: "108k" },
    ],
  },
  quarter: {
    watchTime: "1.42M hrs",
    watchDelta: "+29.1%",
    completionRate: "69.8%",
    completionDelta: "+4.6%",
    churnRate: "1.9%",
    churnDelta: "-1.2%",
    activeEngagement: "16,410",
    activeDelta: "+31%",
    series: [
      { label: "Jan", viewsPct: 52, compPct: 36, viewsLabel: "310k", compLabel: "214k" },
      { label: "Feb", viewsPct: 64, compPct: 45, viewsLabel: "382k", compLabel: "268k" },
      { label: "Mar", viewsPct: 76, compPct: 53, viewsLabel: "454k", compLabel: "316k" },
      { label: "Apr", viewsPct: 84, compPct: 60, viewsLabel: "496k", compLabel: "352k" },
      { label: "May", viewsPct: 91, compPct: 66, viewsLabel: "540k", compLabel: "389k" },
      { label: "Jun", viewsPct: 98, compPct: 73, viewsLabel: "584k", compLabel: "428k" },
    ],
  },
};

/** The heatmap's topics; the display name is localized, everything else is prototype data. */
const TRENDING_TOPICS: {
  id: string;
  nameKey: ScholarOsAnalyticsTopicId;
  growth: string;
  intensity: number;
  articles: number;
  query: string;
}[] = [
  { id: "topic-ai", nameKey: "ai", growth: "+42%", intensity: 92, articles: 184, query: "Quantum" },
  { id: "topic-ling", nameKey: "linguistics", growth: "+18%", intensity: 76, articles: 129, query: "Vellum" },
  { id: "topic-econ", nameKey: "economics", growth: "+12%", intensity: 61, articles: 94, query: "Architecture" },
];

const RETENTION_COHORTS = [
  { cohort: "May 01 - 07", users: "3,412", w1: 100, w2: 84, w3: 76, w4: 71 },
  { cohort: "Apr 24 - 30", users: "2,980", w1: 100, w2: 81, w3: 72, w4: 67 },
  { cohort: "Apr 17 - 23", users: "2,745", w1: 100, w2: 79, w3: 69, w4: 64 },
];

const COMPLETION_FUNNEL: {
  stageKey: "impressions" | "opened" | "deepReading" | "download";
  count: string;
  pct: number;
}[] = [
  { stageKey: "impressions", count: "124.5k", pct: 100 },
  { stageKey: "opened", count: "42.1k", pct: 68 },
  { stageKey: "deepReading", count: "18.4k", pct: 44 },
  { stageKey: "download", count: "9.2k", pct: 26 },
];

const RANGE_ORDER: ScholarOsAnalyticsRange[] = ["7d", "30d", "quarter"];

const countFormatter = new Intl.NumberFormat("en-US");
const bucketFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "2-digit",
  timeZone: "UTC",
});
const dayFormatter = new Intl.DateTimeFormat("en-US", { day: "2-digit", timeZone: "UTC" });

/** Renders a watched-seconds total with the prototype's `k hrs` / `M hrs` shorthand. */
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

/**
 * Shapes a live watch series into the chart's bar geometry, scaling each bar against the busiest
 * bucket so the tallest reaches the plot top. Falls back to the prototype series when no telemetry
 * has been recorded yet.
 */
function buildSeriesPoints(
  live: ScholarOsAnalyticsRangeMetrics | undefined,
  fallback: AnalyticsSeriesPoint[],
): AnalyticsSeriesPoint[] {
  if (!live || live.series.length === 0) {
    return fallback;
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

  const hasLiveTopics = Boolean(liveMetrics && liveMetrics.topTags.length > 0);
  const maxTagCount = hasLiveTopics
    ? Math.max(1, ...liveMetrics!.topTags.map((entry) => entry.count))
    : 1;
  const heatmapTopics = hasLiveTopics
    ? liveMetrics!.topTags.slice(0, 5).map((entry) => ({
        id: `live-tag-${entry.tag}`,
        label: entry.tag,
        articles: entry.count,
        intensity: Math.max(20, Math.round((entry.count / maxTagCount) * 100)),
        growth: "Live",
        href: `/archive?tag=${encodeURIComponent(entry.tag)}`,
      }))
    : TRENDING_TOPICS.map((topic) => ({
        id: topic.id,
        label: labels.topics[topic.nameKey],
        articles: topic.articles,
        intensity: topic.intensity,
        growth: `${topic.growth} ${labels.heatmap.growthWord}`,
        href: `/archive?q=${encodeURIComponent(topic.query)}`,
      }));

  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    heatmapTopics[0]?.id ?? "topic-ai",
  );

  const preset = RANGE_PRESETS[range];
  const rangeLabel = labels.rangeLabels[range];
  const live = liveMetrics?.ranges?.[range];

  const seriesPoints = buildSeriesPoints(live, preset.series);

  const cohortRows =
    liveMetrics?.cohorts && liveMetrics.cohorts.length > 0
      ? liveMetrics.cohorts.map((cohort) => ({
          cohort: formatCohortLabel(cohort.weekStart),
          users: countFormatter.format(cohort.users),
          w1: cohort.retention[0],
          w2: cohort.retention[1],
          w3: cohort.retention[2],
          w4: cohort.retention[3],
        }))
      : RETENTION_COHORTS;

  const kpiCards = live
    ? [
        { label: labels.kpi.watchTime, value: formatWatchHours(live.watchTimeSeconds), delta: undefined, live: true, icon: "schedule" },
        { label: labels.kpi.completionRate, value: live.totalRecords > 0 ? formatPercent(live.completionRate) : "—", delta: undefined, live: true, icon: "task_alt" },
        { label: labels.kpi.churnRate, value: preset.churnRate, delta: preset.churnDelta, live: false, icon: "trending_down" },
        { label: labels.kpi.activeEngagement, value: countFormatter.format(live.activeUsers), delta: undefined, live: true, icon: "groups" },
      ]
    : [
        { label: labels.kpi.watchTime, value: preset.watchTime, delta: preset.watchDelta, live: false, icon: "schedule" },
        { label: labels.kpi.completionRate, value: preset.completionRate, delta: preset.completionDelta, live: false, icon: "task_alt" },
        { label: labels.kpi.churnRate, value: preset.churnRate, delta: preset.churnDelta, live: false, icon: "trending_down" },
        { label: labels.kpi.activeEngagement, value: preset.activeEngagement, delta: preset.activeDelta, live: false, icon: "groups" },
      ];

  const funnelStages: Record<(typeof COMPLETION_FUNNEL)[number]["stageKey"], string> = {
    impressions: labels.funnel.impressions,
    opened: labels.funnel.opened,
    deepReading: labels.funnel.deepReading,
    download: labels.funnel.download,
  };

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
                kpis: kpiCards.map((kpi) => ({ label: kpi.label, value: kpi.value, delta: kpi.delta ?? "" })),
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

      {/* Live Archive Telemetry Strip */}
      {liveMetrics && (
        <div
          className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6"
          data-testid="scholar-os-live-telemetry"
        >
          {[
            { label: "Published", value: liveMetrics.publishedCount, icon: "verified" },
            { label: "In Review", value: liveMetrics.inReviewCount, icon: "rate_review" },
            { label: "Drafts", value: liveMetrics.draftCount, icon: "edit_note" },
            { label: "Discussions", value: liveMetrics.threadCount, icon: "forum" },
            { label: "Sessions", value: liveMetrics.sessionCount, icon: "event" },
          ].map((metric) => (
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

      {/* Telemetry source disclaimer: watch panels are live; the remaining panels stay benchmark */}
      <div className="mb-4 px-3.5 py-2 rounded-xl bg-surface-container border border-outline-variant/20 flex items-center justify-between gap-2 text-xs text-on-surface-variant">
        <span>
          Archive counts, topic distribution, and watch telemetry (watch-time, completion, active
          engagement, and retention) are live from PostgreSQL. Churn, the completion funnel, and
          platform vitality remain reference benchmarks until their event sources are connected.
        </span>
        <span className="px-2 py-0.5 rounded-md bg-tertiary/15 text-tertiary text-[10px] font-bold uppercase shrink-0">
          Live + Benchmark
        </span>
      </div>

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
              {kpi.live ? (
                <span className="px-2 py-0.5 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase">
                  Live
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">
                  {kpi.delta}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row: 2/3 Engagement Trends + 1/3 Trending Topics Heatmap */}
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
        </section>

        {/* Trending Topics Heatmap */}
        <section className="xl:col-span-4 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-headline font-bold text-base text-on-surface">{labels.heatmap.title}</h2>
                <p className="text-xs text-on-surface-variant">{labels.heatmap.subtitle}</p>
              </div>
              <span className="material-symbols-outlined text-tertiary">local_fire_department</span>
            </div>

            <div className="space-y-3">
              {heatmapTopics.map((topic) => {
                const selected = topic.id === selectedTopicId;

                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setSelectedTopicId(topic.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                      selected
                        ? "bg-primary/10 border-primary/45"
                        : "bg-surface-container-high/55 border-outline-variant/20 hover:border-outline-variant/40"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-headline font-bold text-sm text-on-surface">
                        {topic.label}
                      </span>
                      <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                        {topic.growth}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden mb-1.5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary to-tertiary"
                        style={{ width: `${topic.intensity}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                      <span>
                        {topic.articles} {labels.heatmap.manuscriptsWord}
                      </span>
                      <span>
                        {labels.heatmap.indexWord} {topic.intensity}/100
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const active =
                heatmapTopics.find((topic) => topic.id === selectedTopicId) ?? heatmapTopics[0];

              router.push(active?.href ?? "/archive");
            }}
            className="mt-4 w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-primary hover:bg-primary/10 transition-colors flex items-center justify-center gap-1.5"
          >
            <span>{labels.heatmap.explore}</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </button>
        </section>
      </div>

      {/* Retention Cohorts & Completion Funnel */}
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
        </section>

        {/* Completion Funnel */}
        <section className="xl:col-span-5 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-headline font-bold text-base text-on-surface">{labels.funnel.title}</h2>
              <p className="text-xs text-on-surface-variant">{labels.funnel.subtitle}</p>
            </div>
            <span className="material-symbols-outlined text-primary">filter_alt</span>
          </div>

          <div className="space-y-4">
            {COMPLETION_FUNNEL.map((step, index) => (
              <div key={step.stageKey}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-on-surface">
                    {index + 1}. {funnelStages[step.stageKey]}
                  </span>
                  <span className="font-headline font-extrabold text-primary">{step.count}</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-surface-container-high overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-tertiary transition-all"
                    style={{ width: `${step.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Platform Vitality Monitoring Footer Card */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">monitoring</span>
            </div>
            <div>
              <h2 className="font-headline font-bold text-sm sm:text-base text-on-surface">
                {labels.vitality.title}
              </h2>
              <p className="text-xs text-on-surface-variant">{labels.vitality.subtitle}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-8">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.vitality.uptime}
              </div>
              <div className="font-headline text-lg font-extrabold text-emerald-700 dark:text-emerald-400">99.998%</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.vitality.latency}
              </div>
              <div className="font-headline text-lg font-extrabold text-on-surface">124ms</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {labels.vitality.errorRate}
              </div>
              <div className="font-headline text-lg font-extrabold text-primary">0.04%</div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
