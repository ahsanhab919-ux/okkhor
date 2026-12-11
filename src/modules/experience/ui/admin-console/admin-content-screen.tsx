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
  const [takedownId, setTakedownId] = useState<string | null>(null);
  const [takedownReason, setTakedownReason] = useState("");

  const filtered = useMemo(() => {
    if (statusFilter === "ALL") {
      return items;
    }
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  function applyItem(item: AdminContentRow, updated: { status: string; updatedAt: string }) {
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id ? { ...row, status: updated.status, updatedAt: updated.updatedAt } : row,
      ),
    );
  }

  /**
   * The administrator unpublish: a published item returns to draft and leaves the catalogue. The
   * transition is recorded in the append-only audit ledger.
   */
  async function unpublish(item: AdminContentRow) {
    setBusyId(item.id);
    try {
      const response = await fetch(`/api/content/items/${encodeURIComponent(item.id)}/unpublish`, {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        showToast("Could not unpublish this item.", "warning");
        return;
      }

      applyItem(item, { status: "draft", updatedAt: new Date().toISOString() });
      showToast(`"${item.title}" unpublished.`, "success");
    } catch {
      showToast("Network error while unpublishing the item.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  /**
   * The administrator takedown: an immediate, permanent removal for copyright, abuse, or a policy
   * violation. A stated reason is required and recorded in the append-only audit ledger.
   */
  async function takedown(item: AdminContentRow) {
    if (!takedownReason.trim()) {
      showToast("A takedown reason is required.", "warning");
      return;
    }

    setBusyId(item.id);
    try {
      const response = await fetch(`/api/content/items/${encodeURIComponent(item.id)}/takedown`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: takedownReason.trim() }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        showToast(payload?.error?.message ?? "Could not take down this item.", "warning");
        return;
      }

      applyItem(item, { status: "removed", updatedAt: new Date().toISOString() });
      setTakedownId(null);
      setTakedownReason("");
      showToast(`"${item.title}" taken down and removed from the catalogue.`, "success");
    } catch {
      showToast("Network error while taking down the item.", "warning");
    } finally {
      setBusyId(null);
    }
  }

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
            Claim submitted manuscripts, publish approved research to All Episodes, or send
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
          <option value="removed">Removed</option>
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
            const takedownable = item.status !== "removed";
            return (
              <article
                key={item.id}
                className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col gap-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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
                      href={`/admin-console/content/${item.id}`}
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
                    {item.status === "published" && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void unpublish(item)}
                        className="px-3 py-1.5 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface disabled:opacity-50"
                      >
                        Unpublish
                      </button>
                    )}
                    {takedownable && (
                      <button
                        type="button"
                        aria-expanded={takedownId === item.id}
                        disabled={busyId === item.id}
                        onClick={() => {
                          setTakedownId((prev) => (prev === item.id ? null : item.id));
                          setTakedownReason("");
                        }}
                        className="ml-auto px-3.5 py-2 rounded-xl bg-red-500/15 text-red-700 dark:text-red-400 text-xs font-bold disabled:opacity-50"
                      >
                        {takedownId === item.id ? "Cancel takedown" : "Take down"}
                      </button>
                    )}
                  </div>
                </div>

                {takedownable && takedownId === item.id && (
                  <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/5 space-y-2">
                    <label
                      htmlFor={`content-takedown-reason-${item.id}`}
                      className="block text-[11px] font-bold text-on-surface-variant"
                    >
                      Takedown reason (recorded in the audit ledger)
                    </label>
                    <textarea
                      id={`content-takedown-reason-${item.id}`}
                      rows={3}
                      value={takedownReason}
                      onChange={(event) => setTakedownReason(event.target.value)}
                      placeholder="Copyright claim, abusive material, or policy violation…"
                      className="w-full bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2"
                    />
                    <button
                      type="button"
                      disabled={busyId === item.id || !takedownReason.trim()}
                      onClick={() => void takedown(item)}
                      className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50"
                    >
                      Confirm takedown
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
