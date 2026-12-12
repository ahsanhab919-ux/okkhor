import { redirect } from "next/navigation";
import React from "react";

import { listContentItems } from "@/src/modules/content/application/content-service";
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

import { getSettingsViewer } from "../../../settings-session";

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
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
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

  const items = await listContentItems({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims });
  const published = items.filter((item) => item.status === "published");
  const summarized = published.filter((item) => item.summaryBn.trim().length > 0);
  const coveragePercent =
    published.length === 0 ? 0 : Math.round((summarized.length / published.length) * 100);

  const coverage = [
    { label: "Total items", value: items.length },
    { label: "Published", value: published.length },
    { label: "Unpublished", value: items.length - published.length },
    { label: "With Bangla summary", value: summarized.length },
    { label: "Missing Bangla summary", value: published.length - summarized.length },
  ];

  return (
    <>
      <div className="mb-6">
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          Administration
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
          AI Summarization
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          The summarization provider this process resolves — and how much of the archive carries a
          Bangla summary. Every value is read from the running configuration and the records.
        </p>
      </div>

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
            {summarized.length} of {published.length} published items carry a Bangla summary (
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
        This surface is read-only. The platform does not author, draft, or regenerate research — it
        summarizes on submit — so this view reports the resolved provider and the coverage, and offers
        no pipeline to run.
      </p>
    </>
  );
}
