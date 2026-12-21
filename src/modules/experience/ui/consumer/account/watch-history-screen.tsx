"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { localizePath } from "@/src/modules/platform/domain/locale-path";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { useScholarOsChrome } from "../../scholar-os/scholar-os-chrome";

export type WatchHistoryEntry = {
  itemId: string;
  title: string;
  posterSrc: string;
  positionSeconds: number;
  durationSeconds?: number;
  completedAt?: string;
  updatedAt: string;
};

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Viewing Activity / Watch History (`/account/history`): backed by real Postgres `watch_progress`
 * and `DELETE /api/watch/progress` (per-title removal and clear-all).
 */
export function WatchHistoryScreen({
  initialItems,
  locale = "en",
}: {
  initialItems: WatchHistoryEntry[];
  locale?: Locale;
}) {
  const { showToast } = useScholarOsChrome();
  const [items, setItems] = useState<WatchHistoryEntry[]>(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);

  async function removeItem(itemId: string) {
    if (busyId || clearingAll) return;
    setBusyId(itemId);
    try {
      const res = await fetch(`/api/watch/progress?itemId=${encodeURIComponent(itemId)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed");
      setItems((prev) => prev.filter((item) => item.itemId !== itemId));
      showToast("Removed from watch history.", "success");
    } catch {
      showToast("Could not remove this item right now.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  async function clearAll() {
    if (clearingAll || items.length === 0) return;
    setClearingAll(true);
    try {
      const res = await fetch("/api/watch/progress", {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed");
      setItems([]);
      showToast("Watch history cleared.", "success");
    } catch {
      showToast("Could not clear watch history right now.", "warning");
    } finally {
      setClearingAll(false);
    }
  }

  return (
    <section className="max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
            Viewing Activity
          </p>
          <h1 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface">
            Watch History
          </h1>
          <p className="text-sm text-on-surface-variant">
            Review episodes you have started watching or remove titles from Continue Watching.
          </p>
        </div>

        {items.length > 0 ? (
          <button
            type="button"
            disabled={clearingAll}
            onClick={() => void clearAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-error/40 bg-error/5 px-4 py-2 text-xs font-bold text-error hover:bg-error/10 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-base">delete_sweep</span>
            <span>{clearingAll ? "Clearing…" : "Clear all history"}</span>
          </button>
        ) : null}
      </header>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-8 text-center">
          <p className="text-sm text-on-surface-variant">Your watch history is empty.</p>
          <Link
            href={localizePath(locale, "/archive")}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0072d2] px-4 py-2 text-xs font-bold text-white hover:bg-[#0063e5]"
          >
            Browse Archive
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const isCompleted = Boolean(item.completedAt);
            const pct =
              !isCompleted && item.durationSeconds && item.durationSeconds > 0
                ? Math.min(100, Math.round((item.positionSeconds / item.durationSeconds) * 100))
                : undefined;
            const archiveHref = localizePath(locale, `/archive/${item.itemId}`);

            return (
              <li
                key={item.itemId}
                className="flex flex-col gap-4 rounded-2xl border border-outline-variant/30 bg-surface-container p-4 sm:flex-row sm:items-center"
              >
                <Link
                  href={archiveHref}
                  className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-black/40 sm:w-40"
                >
                  <Image
                    src={item.posterSrc}
                    alt={item.title}
                    fill
                    sizes="(max-width: 640px) 100vw, 160px"
                    className="object-cover"
                  />
                </Link>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-on-surface-variant">
                    {isCompleted ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                        <span className="material-symbols-outlined text-xs">check_circle</span>
                        Completed
                      </span>
                    ) : null}
                    <span>
                      Watched {item.updatedAt.slice(0, 10)}
                      {!isCompleted
                        ? ` · ${formatTime(item.positionSeconds)}${
                            item.durationSeconds ? ` / ${formatTime(item.durationSeconds)}` : ""
                          }`
                        : ""}
                    </span>
                  </div>
                  <h2 className="truncate font-headline text-base font-bold text-on-surface">
                    <Link href={archiveHref} className="hover:text-primary">
                      {item.title}
                    </Link>
                  </h2>
                  {pct !== undefined ? (
                    <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-container-high">
                      <div
                        className="h-full rounded-full bg-[#0072d2]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={archiveHref}
                    className="rounded-xl bg-[#0072d2] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0063e5]"
                  >
                    {isCompleted ? "Watch again" : "Resume"}
                  </Link>
                  <button
                    type="button"
                    disabled={busyId === item.itemId || clearingAll}
                    onClick={() => void removeItem(item.itemId)}
                    aria-label={`Remove ${item.title} from watch history`}
                    className="rounded-xl border border-outline-variant/40 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface-variant hover:border-error/50 hover:text-error disabled:opacity-50"
                  >
                    {busyId === item.itemId ? "Removing…" : "Remove"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
