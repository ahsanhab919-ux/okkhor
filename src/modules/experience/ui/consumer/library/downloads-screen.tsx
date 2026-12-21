"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

import { localizePath } from "@/src/modules/platform/domain/locale-path";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { useScholarOsChrome } from "../../scholar-os/scholar-os-chrome";
import {
  downloadResearchBibtex,
  downloadResearchMonographHtml,
} from "../research-exports";

export type DownloadableMonograph = {
  id: string;
  title: string;
  abstract: string;
  summaryBn: string;
  authorName: string;
  tags: string[];
  publishedAt: string;
  posterSrc: string;
  sourceUrl?: string;
};

const OFFLINE_STORAGE_KEY_PREFIX = "okkhor:offline-downloads";

function storageKeyFor(userId?: string): string {
  return userId ? `${OFFLINE_STORAGE_KEY_PREFIX}:${userId}` : OFFLINE_STORAGE_KEY_PREFIX;
}

function readDownloadedIds(userId?: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKeyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeDownloadedIds(ids: string[], userId?: string) {
  try {
    window.localStorage.setItem(storageKeyFor(userId), JSON.stringify(ids));
  } catch {
    // Ignore restricted storage.
  }
}

/**
 * Offline Downloads Manager (`/library/downloads`): surfaces the member's real plan download quota
 * (`resolveTierPolicy().maxDownloads`) and lets them export & track offline-ready HTML monographs
 * and BibTeX citations from their saved library.
 */
export function DownloadsScreen({
  items,
  planName,
  maxDownloads,
  locale = "en",
  userId,
}: {
  items: DownloadableMonograph[];
  planName: string;
  maxDownloads: number;
  locale?: Locale;
  userId?: string;
}) {
  const { showToast } = useScholarOsChrome();
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);

  useEffect(() => {
    setDownloadedIds(readDownloadedIds(userId));
  }, [userId]);

  const downloadedSet = new Set(downloadedIds);
  const usedCount = items.filter((item) => downloadedSet.has(item.id)).length;
  const pct = maxDownloads > 0 ? Math.min(100, Math.round((usedCount / maxDownloads) * 100)) : 0;

  function handleDownload(item: DownloadableMonograph) {
    if (!downloadedSet.has(item.id) && usedCount >= maxDownloads) {
      showToast(
        `Your ${planName} plan includes up to ${maxDownloads} offline downloads. Remove one or upgrade your plan.`,
        "warning",
      );
      return;
    }

    downloadResearchMonographHtml(item);
    if (!downloadedSet.has(item.id)) {
      const next = [...downloadedIds, item.id];
      setDownloadedIds(next);
      writeDownloadedIds(next, userId);
    }
    showToast("Monograph saved for offline reading.", "success");
  }

  function handleRemove(itemId: string) {
    const next = downloadedIds.filter((id) => id !== itemId);
    setDownloadedIds(next);
    writeDownloadedIds(next, userId);
    showToast("Removed from offline downloads list.", "info");
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6 py-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
            Offline Study
          </p>
          <h1 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface">
            Downloads
          </h1>
          <p className="text-sm text-on-surface-variant">
            Export bilingual monographs and citations from your library for offline reading.
          </p>
        </div>
        <Link
          href={localizePath(locale, "/library")}
          className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant/40 bg-surface-container px-4 py-2 text-xs font-bold text-on-surface hover:border-primary"
        >
          <span className="material-symbols-outlined text-base">arrow_back</span>
          <span>Back to Library</span>
        </Link>
      </header>

      <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Offline quota · {planName}
            </p>
            <p className="mt-0.5 text-sm font-bold text-on-surface">
              {usedCount} of {maxDownloads} offline downloads used
            </p>
          </div>
          <Link
            href={localizePath(locale, "/account/plan")}
            className="text-xs font-bold text-primary hover:underline"
          >
            Manage plan
          </Link>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-container-high">
          <div
            className="h-full rounded-full bg-[#0072d2] transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-8 text-center">
          <p className="text-sm text-on-surface-variant">
            Save monographs to your library first to make them available for offline download.
          </p>
          <Link
            href={localizePath(locale, "/archive")}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0072d2] px-4 py-2 text-xs font-bold text-white hover:bg-[#0063e5]"
          >
            Explore Archive
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isDownloaded = downloadedSet.has(item.id);
            return (
              <article
                key={item.id}
                className="flex flex-col gap-4 rounded-2xl border border-outline-variant/30 bg-surface-container p-4 sm:flex-row sm:items-center"
              >
                <Link
                  href={localizePath(locale, `/archive/${item.id}`)}
                  className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-black/40 sm:w-44"
                >
                  <Image
                    src={item.posterSrc}
                    alt={item.title}
                    fill
                    sizes="(max-width: 640px) 100vw, 176px"
                    className="object-cover"
                  />
                </Link>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isDownloaded ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                        <span className="material-symbols-outlined text-xs">download_done</span>
                        Downloaded
                      </span>
                    ) : null}
                    <span className="text-[11px] text-on-surface-variant">{item.authorName}</span>
                  </div>
                  <h2 className="truncate font-headline text-base font-bold text-on-surface">
                    <Link href={localizePath(locale, `/archive/${item.id}`)} className="hover:text-primary">
                      {item.title}
                    </Link>
                  </h2>
                  <p className="line-clamp-1 text-xs text-on-surface-variant">{item.abstract}</p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0072d2] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0063e5]"
                  >
                    <span className="material-symbols-outlined text-base">download</span>
                    <span>{isDownloaded ? "Re-download" : "Download HTML"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadResearchBibtex(item);
                      showToast("BibTeX citation downloaded.", "success");
                    }}
                    className="rounded-xl border border-outline-variant/40 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-outline"
                  >
                    BibTeX
                  </button>
                  {isDownloaded ? (
                    <button
                      type="button"
                      onClick={() => handleRemove(item.id)}
                      aria-label={`Remove ${item.title} from downloads`}
                      className="rounded-xl p-2 text-on-surface-variant hover:bg-error/10 hover:text-error"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
