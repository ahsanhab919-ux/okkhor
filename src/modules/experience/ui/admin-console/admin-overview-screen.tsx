"use client";

import Link from "next/link";

export type AdminOverviewMetrics = {
  totalUsers: number;
  verifiedScholars: number;
  pendingVerifications: number;
  pendingContentReviews: number;
  publishedItems: number;
  openReports: number;
  mediaBatches: number;
  settledRevenueBdt: number;
  pendingRevenueBdt: number;
  openTasks: number;
  readinessEvents: number;
};

export function AdminOverviewConsoleScreen({ metrics }: { metrics: AdminOverviewMetrics }) {
  const kpiCards = [
    { label: "Total Members", value: metrics.totalUsers.toLocaleString("en-US"), icon: "group", href: "/admin-console/users" },
    { label: "Verified Scholars", value: metrics.verifiedScholars.toLocaleString("en-US"), icon: "verified_user", href: "/admin-console/scholars" },
    { label: "Published Archive", value: metrics.publishedItems.toLocaleString("en-US"), icon: "auto_stories", href: "/admin-console/content" },
    { label: "Settled Ledger (BDT)", value: `৳${metrics.settledRevenueBdt.toLocaleString("en-US")}`, icon: "payments", href: "/admin-console/payments" },
  ];

  const actionQueues = [
    { label: "Pending Scholar Verifications", count: metrics.pendingVerifications, href: "/admin-console/scholars", icon: "badge", tone: "text-primary" },
    { label: "Editorial Content Reviews", count: metrics.pendingContentReviews, href: "/admin-console/content", icon: "fact_check", tone: "text-tertiary" },
    { label: "Open Community Reports", count: metrics.openReports, href: "/admin-console/community/reports", icon: "flag", tone: "text-error" },
    { label: "Open Operational Tasks", count: metrics.openTasks, href: "/admin-console/tasks", icon: "task_alt", tone: "text-emerald-700 dark:text-emerald-400" },
    { label: "R2 Media Ingestion Batches", count: metrics.mediaBatches, href: "/admin-console/upload", icon: "cloud_upload", tone: "text-primary" },
    { label: "Operational Calendar Events", count: metrics.readinessEvents, href: "/admin-console/settings", icon: "calendar_month", tone: "text-indigo-700 dark:text-indigo-400" },
  ];

  return (
    <>
      <div className="mb-6">
        <span className="text-[11px] font-bold uppercase tracking-widest text-tertiary">
          Platform Command Center
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
          Admin Overview
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Live operational snapshot across Okkhor identity, editorial review, R2 media, community
          moderation, BDT revenue ledger, and operational readiness.
        </p>
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {kpiCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {card.label}
              </span>
              <span className="material-symbols-outlined text-primary">{card.icon}</span>
            </div>
            <div className="font-headline text-3xl font-extrabold text-on-surface">
              {card.value}
            </div>
          </Link>
        ))}
      </div>

      {/* Action Queues */}
      <section className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-headline font-bold text-base text-on-surface">
            Active Governance Queues
          </h2>
          <span className="text-xs text-on-surface-variant">
            +৳{metrics.pendingRevenueBdt.toLocaleString("en-US")} pending settlement
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {actionQueues.map((queue) => (
            <Link
              key={queue.label}
              href={queue.href}
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/15 hover:border-primary/40 transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className={`material-symbols-outlined ${queue.tone}`}>{queue.icon}</span>
                <span className="text-xs font-bold text-on-surface truncate">{queue.label}</span>
              </div>
              <span className="font-headline text-xl font-extrabold text-on-surface shrink-0">
                {queue.count}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
