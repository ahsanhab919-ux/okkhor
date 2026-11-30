"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

export type AdminContentRow = {
  id: string;
  title: string;
  status: string;
  tags: string[];
  hasBanglaSummary: boolean;
  updatedAt: string;
};

export function AdminContentConsoleScreen({ initialItems }: { initialItems: AdminContentRow[] }) {
  const { showToast } = useScholarOsChrome();
  const [items, setItems] = useState(initialItems);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (statusFilter === "ALL") {
      return items;
    }
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  async function review(
    item: AdminContentRow,
    status: "under_review" | "published" | "changes_requested",
  ) {
    setBusyId(item.id);
    try {
      const response = await fetch(`/api/content/reviews/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status,
          updatedAt: item.updatedAt,
          ...(status === "changes_requested"
            ? { reviewNote: "Please refine citations and Bangla summary clarity." }
            : {}),
        }),
      });

      if (!response.ok) {
        showToast("Could not update editorial review status.", "warning");
        return;
      }

      const payload = (await response.json()) as { item?: { status: string; updatedAt: string } };
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                status: payload.item?.status ?? status,
                updatedAt: payload.item?.updatedAt ?? new Date().toISOString(),
              }
            : row,
        ),
      );
      showToast(`"${item.title}" updated to ${status}.`, "success");
    } catch {
      showToast("Network error while updating review status.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Editorial Pipeline
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Content Review & Publishing
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Claim submitted manuscripts, publish approved monographs to the Master Archive, or send
            items back for revisions.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label="Filter content by status"
          className="bg-surface-container border border-outline-variant/25 text-on-surface text-xs font-semibold rounded-xl px-3.5 py-2.5 self-start md:self-auto"
        >
          <option value="ALL">All Statuses ({items.length})</option>
          <option value="submitted">Submitted</option>
          <option value="under_review">Under Review</option>
          <option value="published">Published</option>
          <option value="changes_requested">Changes Requested</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <section className="p-10 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
          No research items match this filter.
        </section>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const canReview = item.status === "submitted" || item.status === "under_review";
            return (
              <article
                key={item.id}
                className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-headline font-bold text-base text-on-surface">
                      {item.title}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
                      {item.status}
                    </span>
                    {!item.hasBanglaSummary && (
                      <span className="px-2 py-0.5 rounded-full bg-tertiary/15 text-tertiary text-[10px] font-bold">
                        Missing BN Summary
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-on-surface-variant mt-1">
                    Updated {item.updatedAt.slice(0, 10)} · {item.tags.join(", ") || "Untagged"}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/admin/content/review/${item.id}`}
                    className="px-3 py-1.5 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface"
                  >
                    Full Review
                  </Link>
                  {item.status === "submitted" && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void review(item, "under_review")}
                      className="px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold disabled:opacity-50"
                    >
                      Claim
                    </button>
                  )}
                  {canReview && item.hasBanglaSummary && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void review(item, "published")}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold disabled:opacity-50"
                    >
                      Publish
                    </button>
                  )}
                  {canReview && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void review(item, "changes_requested")}
                      className="px-3 py-1.5 rounded-xl bg-tertiary/15 text-tertiary text-xs font-bold disabled:opacity-50"
                    >
                      Request Changes
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
