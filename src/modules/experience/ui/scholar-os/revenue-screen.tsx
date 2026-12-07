"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import type { ScholarOsRevenueLabels, ScholarOsRevenuePortfolioItem } from "./types";

type RevenueTimeframe = "realtime" | "30d" | "yearly";

const TIMEFRAME_ORDER: readonly RevenueTimeframe[] = ["realtime", "30d", "yearly"];

/** The publication window each timeframe scopes the works metrics to. `null` is the full archive. */
const TIMEFRAME_WINDOW_DAYS: Record<RevenueTimeframe, number | null> = {
  realtime: null,
  "30d": 30,
  yearly: 365,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** True when `publishedAt` falls inside the trailing `days` window (or the window is open-ended). */
function withinWindow(publishedAt: string, days: number | null, now: number): boolean {
  if (days === null) {
    return true;
  }

  const published = new Date(publishedAt).getTime();

  if (Number.isNaN(published)) {
    return true;
  }

  return now - published <= days * DAY_MS;
}

/**
 * Buckets a portfolio into the trailing seven months (the current month is "Now"). Deterministic in
 * `now`, which the server passes down, so it never mismatches on hydration.
 */
function buildCadenceBars(items: ScholarOsRevenuePortfolioItem[], now: Date) {
  const buckets: { key: string; label: string; count: number }[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    const label =
      offset === 0
        ? "Now"
        : date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    buckets.push({ key, label, count: 0 });
  }

  const bucketByKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));

  for (const item of items) {
    const bucket = bucketByKey.get(item.publishedAt.slice(0, 7));

    if (bucket) {
      bucket.count += 1;
    }
  }

  const maxCount = Math.max(1, ...buckets.map((bucket) => bucket.count));

  return buckets.map((bucket) => ({
    label: bucket.label,
    count: bucket.count,
    pct: bucket.count > 0 ? Math.max(12, Math.round((bucket.count / maxCount) * 100)) : 4,
  }));
}

/**
 * The okhor-new `ScholarRevenueDashboardScreen`, ported into Scholar OS and wired to real
 * `okkhor` revenue ledger totals (for administrators) plus the viewer's published research works.
 * The timeframe toggle scopes the works metrics (count, cadence, portfolio table) to a trailing
 * publication window; the ledger balance card is a running total and is not windowed.
 */
export function ScholarOsRevenueScreen({
  labels,
  settledBdt,
  pendingBdt,
  portfolio,
  generatedAt,
}: {
  labels: ScholarOsRevenueLabels;
  settledBdt: number;
  pendingBdt: number;
  portfolio: ScholarOsRevenuePortfolioItem[];
  generatedAt: string;
}) {
  const [timeframe, setTimeframe] = useState<RevenueTimeframe>("realtime");
  const [topicFilter, setTopicFilter] = useState<string>("ALL");

  const now = useMemo(() => new Date(generatedAt).getTime(), [generatedAt]);

  const windowedPortfolio = useMemo(() => {
    const days = TIMEFRAME_WINDOW_DAYS[timeframe];

    return portfolio.filter((item) => withinWindow(item.publishedAt, days, now));
  }, [portfolio, timeframe, now]);

  const cadenceBars = useMemo(
    () => buildCadenceBars(windowedPortfolio, new Date(now)),
    [windowedPortfolio, now],
  );

  const topics = useMemo(() => {
    const unique = new Set<string>();

    for (const item of windowedPortfolio) {
      for (const tag of item.tags) {
        unique.add(tag);
      }
    }

    return ["ALL", ...Array.from(unique).sort()];
  }, [windowedPortfolio]);

  const filteredPortfolio = useMemo(() => {
    if (topicFilter === "ALL") {
      return windowedPortfolio;
    }

    return windowedPortfolio.filter((item) => item.tags.includes(topicFilter));
  }, [windowedPortfolio, topicFilter]);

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
      </div>

      {/* Top 3-Card Bento Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Net Balance Card */}
        <section className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {labels.netBalance}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold">
                BDT
              </span>
            </div>
            <div className="font-headline text-3xl sm:text-4xl font-extrabold text-on-surface tracking-tight">
              ৳{settledBdt.toLocaleString("en-US")}
            </div>
            <p className="text-xs text-on-surface-variant mt-2">
              {fillTemplate(labels.pendingNoteTemplate, {
                amount: pendingBdt.toLocaleString("en-US"),
              })}
            </p>
          </div>

          <div className="flex items-center gap-2.5 mt-6">
            <Link
              href="/scholar-os/wallet"
              className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 hover:opacity-95 transition-all flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-base">account_balance_wallet</span>
              <span>{labels.withdraw}</span>
            </Link>
            <Link
              href="/scholar-os/creator-studio"
              className="py-2.5 px-3.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary transition-colors"
            >
              {labels.newAsset}
            </Link>
          </div>
        </section>

        {/* Published Works Cadence Chart */}
        <section className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col justify-between">
          <div className="flex flex-col gap-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {labels.publishedCount}
              </span>
              <div className="font-headline text-3xl font-extrabold text-on-surface mt-1">
                {windowedPortfolio.length}
              </div>
            </div>
            <div
              aria-label={labels.publishedCount}
              className="inline-flex p-1 rounded-lg bg-surface-container-high border border-outline-variant/20 self-start"
            >
              {TIMEFRAME_ORDER.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => {
                    setTimeframe(tf);
                    setTopicFilter("ALL");
                  }}
                  aria-pressed={timeframe === tf}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
                    timeframe === tf
                      ? "bg-primary text-on-primary-container shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {labels.rangeLabels[tf]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-end justify-between gap-2 h-24 mt-4 pt-2">
            {cadenceBars.map((bar, idx) => (
              <div
                key={bar.label}
                className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
              >
                <div className="w-full relative flex-1 flex items-end">
                  <div
                    title={`${bar.label}: ${bar.count}`}
                    style={{ height: `${Math.max(12, bar.pct)}%` }}
                    className={`w-full rounded-t-lg transition-all ${
                      idx === cadenceBars.length - 1
                        ? "bg-gradient-to-t from-primary to-tertiary"
                        : "bg-primary/35 group-hover:bg-primary/70"
                    }`}
                  />
                </div>
                <span className="text-[10px] font-semibold text-on-surface-variant">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Payout Rails Status Card */}
        <section className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {labels.payoutMethods}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary">
                <span className="material-symbols-outlined text-sm">schedule</span>
                BDT
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-container-high border border-primary/25 flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-lg">account_balance</span>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-on-surface">{labels.railReady}</div>
              </div>
            </div>

            <p className="text-xs text-on-surface-variant leading-relaxed">{labels.railNotice}</p>
          </div>
        </section>
      </div>

      {/* Published Portfolio Performance Table */}
      <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <h2 className="font-headline font-bold text-base text-on-surface">
            {labels.portfolioTitle}
          </h2>
          {topics.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {topics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setTopicFilter(topic)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                    topicFilter === topic
                      ? "bg-primary text-on-primary-container"
                      : "bg-surface-container-high text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {topic === "ALL" ? labels.filterAllCategories : topic}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredPortfolio.length === 0 ? (
          <p className="text-sm text-on-surface-variant py-6 text-center">
            {labels.emptyPortfolio}
          </p>
        ) : (
          <div className="divide-y divide-outline-variant/15">
            {filteredPortfolio.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <Link
                    href={`/archive/${item.id}`}
                    className="font-semibold text-sm text-on-surface hover:text-primary transition-colors"
                  >
                    {item.title}
                  </Link>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-surface-container-high text-[11px] text-on-surface-variant"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="text-xs text-on-surface-variant shrink-0">
                  {item.publishedAt.slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
