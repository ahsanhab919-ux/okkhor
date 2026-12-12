"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useScholarOsChrome } from "./scholar-os-chrome";
import type {
  ScholarOsMediaBatchRow,
  ScholarOsRepositoryItem,
  ScholarOsRepositoryLabels,
} from "./types";

const STATUS_STYLES: Record<ScholarOsRepositoryItem["status"], string> = {
  published: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  submitted: "bg-primary/15 text-primary border-primary/30",
  under_review: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30",
  changes_requested: "bg-tertiary/15 text-tertiary border-tertiary/30",
  draft: "bg-surface-container-high text-on-surface-variant border-outline-variant/30",
  removed: "bg-error/15 text-error border-error/30",
};

const ALL_STATUSES: readonly ScholarOsRepositoryItem["status"][] = [
  "published",
  "submitted",
  "under_review",
  "changes_requested",
  "draft",
  "removed",
];

function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/**
 * The okhor-new `ResearchAssetRepositoryScreen`, ported into Scholar OS and wired to real
 * `okkhor` content manuscripts and (for administrators) R2 media ingestion batches.
 */
export function ScholarOsRepositoryScreen({
  labels,
  initialItems,
  mediaBatches,
  isAdmin,
}: {
  labels: ScholarOsRepositoryLabels;
  initialItems: ScholarOsRepositoryItem[];
  mediaBatches: ScholarOsMediaBatchRow[];
  isAdmin: boolean;
}) {
  const { showToast } = useScholarOsChrome();
  const [items, setItems] = useState<ScholarOsRepositoryItem[]>(initialItems);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ScholarOsRepositoryItem["status"]>("ALL");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) {
        return false;
      }

      if (!q) {
        return true;
      }

      return (
        item.title.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, statusFilter]);

  const countsByStatus = useMemo(() => {
    const counts: Record<ScholarOsRepositoryItem["status"], number> = {
      published: 0,
      submitted: 0,
      under_review: 0,
      changes_requested: 0,
      draft: 0,
      removed: 0,
    };

    for (const item of items) {
      counts[item.status] += 1;
    }

    return counts;
  }, [items]);

  async function handleQuickSubmit(item: ScholarOsRepositoryItem) {
    setSubmittingId(item.id);

    try {
      const response = await fetch(`/api/content/items/${item.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: "submitted",
          updatedAt: item.updatedAt,
        }),
      });

      if (!response.ok) {
        showToast(labels.submitFailedToast, "warning");
        return;
      }

      const payload = (await response.json()) as { item?: { status?: string; updatedAt?: string } };
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                status: "submitted",
                canEdit: false,
                updatedAt: payload.item?.updatedAt ?? new Date().toISOString(),
              }
            : entry,
        ),
      );
      showToast(fillTemplate(labels.submittedToastTemplate, { title: item.title }), "success");
    } catch {
      showToast(labels.submitFailedToast, "warning");
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <>
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
              <span className="material-symbols-outlined text-sm">verified_user</span>
              {labels.eyebrow}
            </span>
            <span className="text-xs text-on-surface-variant font-medium">
              {fillTemplate(labels.activeCountTemplate, { count: items.length })}
            </span>
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface">
            {labels.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{labels.lead}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <Link
              href="/admin-console/upload"
              className="px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary transition-colors flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-base">cloud_upload</span>
              <span>{labels.bulkUpload}</span>
            </Link>
          )}
          <Link
            href="/scholar-os/creator-studio"
            className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-all flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">add_circle</span>
            <span>{labels.newResearch}</span>
          </Link>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-6">
        <div className="relative flex-1">
          <span className="material-symbols-outlined text-lg text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={labels.searchPlaceholder}
            className="w-full bg-surface-container border border-outline-variant/25 rounded-xl pl-10 pr-4 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(event) =>
            setStatusFilter(event.target.value as "ALL" | ScholarOsRepositoryItem["status"])
          }
          aria-label={labels.colStatus}
          className="bg-surface-container border border-outline-variant/25 text-on-surface text-xs font-semibold rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-primary cursor-pointer"
        >
          <option value="ALL">{labels.filterAll}</option>
          {ALL_STATUSES.map((status) => (
            <option key={status} value={status}>
              {labels.statusLabels[status]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Main Manuscript Table (8 cols) */}
        <section className="xl:col-span-8 rounded-2xl bg-surface-container border border-outline-variant/20 overflow-hidden">
          {filteredItems.length === 0 ? (
            <div className="p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                <span className="material-symbols-outlined text-2xl">folder_open</span>
              </div>
              <h2 className="font-headline font-bold text-base text-on-surface">
                {labels.emptyTitle}
              </h2>
              <p className="text-xs text-on-surface-variant mt-1 mb-5">{labels.emptyLead}</p>
              <Link
                href="/scholar-os/creator-studio"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary-container text-xs font-bold"
              >
                <span className="material-symbols-outlined text-base">add_circle</span>
                {labels.newResearch}
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/15 text-[11px] uppercase tracking-wider text-on-surface-variant bg-surface-container-low/50">
                    <th className="py-3 px-4 font-bold">{labels.colTitle}</th>
                    <th className="py-3 px-4 font-bold">{labels.colStatus}</th>
                    <th className="py-3 px-4 font-bold hidden md:table-cell">{labels.colTags}</th>
                    <th className="py-3 px-4 font-bold hidden sm:table-cell">{labels.colUpdated}</th>
                    <th className="py-3 px-4 font-bold text-right">{labels.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10 text-sm">
                  {filteredItems.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-surface-container-high/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5">
                            <span className="material-symbols-outlined text-base">description</span>
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-on-surface truncate max-w-xs sm:max-w-md">
                              {item.title}
                            </p>
                            <span className="text-[11px] text-on-surface-variant">
                              {item.hasBanglaSummary ? "BN + EN" : "EN"}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${STATUS_STYLES[item.status]}`}
                        >
                          {labels.statusLabels[item.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 hidden md:table-cell">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {item.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-md bg-surface-container-high text-[11px] text-on-surface-variant"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-on-surface-variant whitespace-nowrap hidden sm:table-cell">
                        {item.updatedAt.slice(0, 10)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {item.status === "published" && (
                            <Link
                              href={`/archive/${item.id}`}
                              className="px-2.5 py-1 rounded-lg bg-surface-container-high text-xs font-semibold text-on-surface hover:text-primary transition-colors"
                            >
                              {labels.openArchive}
                            </Link>
                          )}
                          {item.canEdit && (
                            <>
                              <Link
                                href={`/studio/${item.id}`}
                                className="px-2.5 py-1 rounded-lg bg-surface-container-high text-xs font-semibold text-on-surface hover:text-primary transition-colors"
                              >
                                {labels.editStudio}
                              </Link>
                              <button
                                type="button"
                                disabled={submittingId === item.id}
                                onClick={() => void handleQuickSubmit(item)}
                                className="px-2.5 py-1 rounded-lg bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 disabled:opacity-50 transition-colors"
                              >
                                {labels.submitReview}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Sidebar: Vault Pipeline & R2 Media Batches (4 cols) */}
        <div className="xl:col-span-4 space-y-5">
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-sm text-on-surface mb-4 flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-lg">inventory_2</span>
              {labels.summaryTitle}
            </h2>
            <div className="space-y-2.5">
              {ALL_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === status ? "ALL" : status)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    statusFilter === status
                      ? "bg-primary/10 border-primary/40 text-primary"
                      : "bg-surface-container-low border-outline-variant/15 text-on-surface hover:border-outline-variant/40"
                  }`}
                >
                  <span>{labels.statusLabels[status]}</span>
                  <span className="font-extrabold">{countsByStatus[status]}</span>
                </button>
              ))}
            </div>
          </section>

          {isAdmin && (
            <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-headline font-bold text-sm text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-tertiary text-lg">cloud_done</span>
                  {labels.mediaBatchesTitle}
                </h2>
                <Link href="/admin-console/upload" className="text-xs font-bold text-primary hover:underline">
                  {labels.bulkUpload}
                </Link>
              </div>
              {mediaBatches.length === 0 ? (
                <p className="text-xs text-on-surface-variant">{labels.mediaBatchesEmpty}</p>
              ) : (
                <div className="space-y-2.5">
                  {mediaBatches.slice(0, 5).map((batch) => (
                    <Link
                      key={batch.id}
                      href={`/admin-console/upload/${batch.id}`}
                      className="block p-3 rounded-xl bg-surface-container-low border border-outline-variant/15 hover:border-primary/40 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-on-surface truncate">
                          {batch.label}
                        </span>
                        <span className="text-[10px] font-bold uppercase text-primary shrink-0">
                          {batch.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-on-surface-variant mt-1">
                        {batch.uploadedCount}/{batch.assetCount} uploaded · {batch.updatedAt.slice(0, 10)}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
