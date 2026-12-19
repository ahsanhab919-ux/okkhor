import { redirect } from "next/navigation";
import React from "react";

import { countItemsByStatus, countPublishedItemsWithSummary } from "@/src/modules/content/application/content-service";
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import {
  resolveAiSummaryDriver,
  resolveOpenRouterModel,
  resolveSummaryModel,
  resolveSummaryProviderName,
  resolveSummaryTimeoutMs,
  type AiSummaryDriver,
  type SummaryProviderName,
} from "@/src/modules/summarization/domain/summarization-config";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

const DRIVER_LABELS: Record<AiSummaryDriver, string> = {
  auto: "Auto",
  fake: "Offline (fake)",
  gemini: "Gemini",
  openrouter: "OpenRouter",
};

const PROVIDER_LABELS: Record<SummaryProviderName, string> = {
  fake: "Offline (fake)",
  gemini: "Gemini",
  openrouter: "OpenRouter",
  unavailable: "Not configured",
};

/** A timeout in milliseconds as seconds when it is a whole number of them, otherwise as ms. */
function formatTimeout(ms: number): string {
  const seconds = ms / 1000;

  return Number.isInteger(seconds) ? `${seconds} second${seconds === 1 ? "" : "s"}` : `${ms} ms`;
}

/**
 * The console's AI summarization surface (`/admin-console/ai`), the surviving-console port of the
 * retired `/admin/ai`. It is Honestly read-only: it reports the provider a summarization run would
 * resolve and the coverage the archive has actually achieved, and offers no control (`ADR-001`).
 */
export default async function AdminConsoleAiPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "content-review")) {
    redirect("/admin-console");
  }

  const resolvedProvider = resolveSummaryProviderName();
  const usesOpenRouter = resolvedProvider === "openrouter";
  const provider = [
    { label: "Driver", value: DRIVER_LABELS[resolveAiSummaryDriver()] },
    { label: "Resolved provider", value: PROVIDER_LABELS[resolvedProvider] },
    { label: "Model", value: usesOpenRouter ? resolveOpenRouterModel() : resolveSummaryModel() },
    { label: "Request timeout", value: formatTimeout(resolveSummaryTimeoutMs()) },
    {
      label: "API key",
      value: (usesOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.GEMINI_API_KEY)
        ? "Configured"
        : "Not set",
    },
  ];

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [statusCounts, summarizedCount] = await Promise.all([
    countItemsByStatus(actor),
    countPublishedItemsWithSummary(actor),
  ]);
  const statusByKey = new Map(statusCounts.map((row) => [row.status, row.count]));
  const totalItems = statusCounts.reduce((sum, row) => sum + row.count, 0);
  const publishedCount = statusByKey.get("published") ?? 0;
  const coveragePercent =
    publishedCount === 0 ? 0 : Math.round((summarizedCount / publishedCount) * 100);

  const coverage = [
    { label: "Total items", value: totalItems },
    { label: "Published", value: publishedCount },
    { label: "Unpublished", value: totalItems - publishedCount },
    { label: "With Bangla summary", value: summarizedCount },
    { label: "Missing Bangla summary", value: publishedCount - summarizedCount },
  ];

  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Administration"
        title="AI Summarization"
        lead="The summarization provider this process resolves â€” and how much of the archive carries a Bangla summary. Every value is read from the running configuration and the records."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-label="Provider"
          className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20"
        >
          <h2 className="font-headline font-bold text-base text-on-surface">Provider</h2>
          <dl className="mt-3 space-y-2">
            {provider.map((entry) => (
              <div
                key={entry.label}
                className="flex items-center justify-between gap-4 text-sm border-b border-outline-variant/10 last:border-b-0 pb-2 last:pb-0"
              >
                <dt className="text-on-surface-variant">{entry.label}</dt>
                <dd className="font-semibold text-on-surface">{entry.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-on-surface-variant mt-3">
            The provider a submit would use, resolved from the summarization configuration.
          </p>
        </section>

        <section
          aria-label="Summary coverage"
          className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20"
        >
          <h2 className="font-headline font-bold text-base text-on-surface">Summary coverage</h2>
          <div className="mt-3 h-2 rounded-full bg-surface-container-high overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${coveragePercent}%` }} />
          </div>
          <p className="text-xs text-on-surface-variant mt-2">
            {summarizedCount} of {publishedCount} published items carry a Bangla summary (
            {coveragePercent}%).
          </p>
          <dl className="mt-3 space-y-2">
            {coverage.map((entry) => (
              <div
                key={entry.label}
                className="flex items-center justify-between gap-4 text-sm border-b border-outline-variant/10 last:border-b-0 pb-2 last:pb-0"
              >
                <dt className="text-on-surface-variant">{entry.label}</dt>
                <dd className="font-semibold text-on-surface">{entry.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-on-surface-variant mt-3">
            Counted from the archive. A published item always carries a summary, filled on submit.
          </p>
        </section>
      </div>

      <p className="text-xs text-on-surface-variant mt-4">
        This surface is read-only. The platform does not author, draft, or regenerate research â€” it
        summarizes on submit â€” so this view reports the resolved provider and the coverage, and offers
        no pipeline to run.
      </p>
    </>
  );
}
