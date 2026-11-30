"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import { resolveResearchCover } from "./cover-art";
import {
  buildResearchBibtex,
  downloadResearchBibtex,
  downloadResearchMonographHtml,
} from "./research-exports";

export type ArchiveCardItem = {
  id: string;
  title: string;
  abstract: string;
  summaryBn: string;
  tags: string[];
  sourceLanguage: string;
  authorId?: string;
  authorName: string;
  publishedAt: string;
  sourceUrl?: string;
};

/**
 * Ported `okhor-new` `MasterArchiveScreen`, wired to real `okkhor` published research items and
 * real Library persistence (`POST /api/library/items` / `DELETE /api/library/items/[id]`).
 */
export function MasterArchiveScreen({
  items,
  initialSavedIds,
  isAuthenticated,
  initialQuery = "",
  initialTag = "ALL",
  embeddedBelowHero = false,
}: {
  items: ArchiveCardItem[];
  initialSavedIds: string[];
  isAuthenticated: boolean;
  initialQuery?: string;
  initialTag?: string;
  embeddedBelowHero?: boolean;
}) {
  const { showToast } = useScholarOsChrome();
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedTag, setSelectedTag] = useState(initialTag || "ALL");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set(initialSavedIds));
  const [previewItem, setPreviewItem] = useState<ArchiveCardItem | null>(null);

  useEffect(() => {
    if (!previewItem) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPreviewItem(null);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewItem]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag);

    if (selectedTag !== "ALL" && !sorted.includes(selectedTag)) {
      sorted.unshift(selectedTag);
    }

    return ["ALL", ...sorted];
  }, [items, selectedTag]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (selectedTag !== "ALL" && !item.tags.includes(selectedTag)) {
        return false;
      }

      if (!q) {
        return true;
      }

      return (
        item.title.toLowerCase().includes(q) ||
        item.abstract.toLowerCase().includes(q) ||
        item.summaryBn.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, selectedTag]);

  const featured = filteredItems[0] ?? items[0];
  const hasActiveFilter = searchQuery.trim().length > 0 || selectedTag !== "ALL";
  const FeaturedHeading = embeddedBelowHero ? "h2" : "h1";

  async function toggleSave(item: ArchiveCardItem) {
    if (!isAuthenticated) {
      showToast("Sign in to save research items to your personal library.", "info");
      return;
    }

    const currentlySaved = savedIds.has(item.id);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (currentlySaved) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });

    try {
      const response = currentlySaved
        ? await fetch(`/api/library/items/${encodeURIComponent(item.id)}`, {
            method: "DELETE",
            credentials: "include",
          })
        : await fetch("/api/library/items", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ itemId: item.id }),
          });

      if (!response.ok) {
        throw new Error("Save failed");
      }

      showToast(
        currentlySaved
          ? `Removed "${item.title}" from your library.`
          : `Saved "${item.title}" to your library.`,
        "success",
      );
    } catch {
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (currentlySaved) {
          next.add(item.id);
        } else {
          next.delete(item.id);
        }
        return next;
      });
      showToast("Could not update your library right now.", "warning");
    }
  }

  return (
    <div id="archive-catalog" className="scroll-mt-20">
      {/* Hero Spotlight or Empty-DB Archive Header */}
      {featured ? (
        <section className="relative rounded-3xl overflow-hidden border border-outline-variant/25 mb-8 bg-surface-container min-h-[320px] flex items-end">
          <Image
            src={resolveResearchCover(featured)}
            alt={featured.title}
            fill
            priority={!embeddedBelowHero}
            sizes="100vw"
            className="object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-surface-container-lowest/80 to-transparent" />

          <div className="relative z-10 p-6 sm:p-8 lg:p-10 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="px-2.5 py-0.5 rounded-md bg-primary/20 text-primary text-[11px] font-bold uppercase tracking-wider">
                Illuminated Master Archive
              </span>
              {featured.summaryBn && (
                <span className="px-2.5 py-0.5 rounded-md bg-tertiary/20 text-tertiary text-[11px] font-bold">
                  বাংলা সারসংক্ষেপ যুক্ত
                </span>
              )}
              <span className="text-xs text-on-surface-variant font-medium">
                {featured.publishedAt.slice(0, 10)} · {featured.authorName}
              </span>
            </div>

            <FeaturedHeading className="font-headline text-2xl sm:text-4xl font-extrabold tracking-tight text-on-surface leading-tight">
              {featured.title}
            </FeaturedHeading>
            <p className="text-sm sm:text-base text-on-surface-variant mt-3 line-clamp-3">
              {featured.abstract}
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-6">
              <Link
                href={`/archive/${featured.id}`}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-all inline-flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">menu_book</span>
                <span>Read Monograph</span>
              </Link>
              <button
                type="button"
                onClick={() => setPreviewItem(featured)}
                className="px-4 py-2.5 rounded-xl bg-surface-container-high/90 border border-outline-variant/30 text-xs font-bold text-on-surface hover:border-primary transition-colors inline-flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">visibility</span>
                <span>Quick Preview</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleSave(featured)}
                className="px-4 py-2.5 rounded-xl bg-surface-container-high/90 border border-outline-variant/30 text-xs font-bold text-on-surface hover:border-primary transition-colors inline-flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">
                  {savedIds.has(featured.id) ? "bookmark_added" : "bookmark_add"}
                </span>
                <span>{savedIds.has(featured.id) ? "Saved" : "Save"}</span>
              </button>
            </div>
          </div>
        </section>
      ) : !embeddedBelowHero ? (
        <section className="rounded-3xl border border-outline-variant/20 bg-surface-container editorial-grid p-6 sm:p-8 mb-8">
          <span className="inline-block px-2.5 py-0.5 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider mb-3">
            Illuminated Master Archive
          </span>
          <h1 className="font-headline text-2xl sm:text-4xl font-extrabold tracking-tight text-on-surface leading-tight">
            Master Research Archive
          </h1>
          <p className="text-sm sm:text-base text-on-surface-variant mt-2 max-w-2xl">
            Explore peer-reviewed bilingual research monographs, multispectral philology notes, and
            Bangla comprehension guides.
          </p>
        </section>
      ) : null}

      {/* Search, Tags & View Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
        <div className="relative flex-1 max-w-xl">
          <span className="material-symbols-outlined text-lg text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter archive by title, Bangla summary, author, or discipline…"
            className="w-full bg-surface-container border border-outline-variant/25 rounded-xl pl-10 pr-4 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <span className="text-xs text-on-surface-variant font-semibold mr-1">
            {filteredItems.length} monographs
          </span>
          <div className="inline-flex p-1 rounded-xl bg-surface-container border border-outline-variant/20">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-primary text-on-primary-container"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-base">grid_view</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "list"
                  ? "bg-primary text-on-primary-container"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-base">view_list</span>
            </button>
          </div>
        </div>
      </div>

      {/* Topic Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-3 mb-6">
        {allTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => setSelectedTag(tag)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors ${
              selectedTag === tag
                ? "bg-primary text-on-primary-container border-primary"
                : "bg-surface-container border-outline-variant/25 text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {tag === "ALL" ? "All Disciplines" : `#${tag}`}
          </button>
        ))}
      </div>

      {/* Catalog Grid / List */}
      {filteredItems.length === 0 ? (
        <section className="p-10 sm:p-12 rounded-2xl bg-surface-container border border-outline-variant/20 text-center">
          <span className="material-symbols-outlined text-4xl text-primary mb-2">auto_stories</span>
          {hasActiveFilter ? (
            <>
              <h2 className="font-headline text-lg font-bold text-on-surface">
                No published monographs match your filter
              </h2>
              <p className="text-xs text-on-surface-variant mt-1">
                Try clearing your search or selecting another discipline tag.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedTag("ALL");
                }}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary/15 border border-primary/30 text-xs font-bold text-primary hover:bg-primary/25 transition-colors"
              >
                <span className="material-symbols-outlined text-sm">restart_alt</span>
                <span>Clear filters</span>
              </button>
            </>
          ) : (
            <>
              <h2 className="font-headline text-lg font-bold text-on-surface">
                No published monographs in the archive yet
              </h2>
              <p className="text-xs text-on-surface-variant mt-1 max-w-md mx-auto">
                Peer-reviewed research monographs and Bangla comprehension guides will appear here
                once published.
              </p>
              <Link
                href="/scholars"
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface hover:border-primary hover:text-primary transition-colors"
              >
                <span className="material-symbols-outlined text-sm text-primary">school</span>
                <span>Explore Verified Scholars</span>
              </Link>
            </>
          )}
        </section>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => {
            const isSaved = savedIds.has(item.id);
            return (
              <article
                key={item.id}
                className="group rounded-2xl bg-surface-container border border-outline-variant/20 overflow-hidden flex flex-col hover:border-primary/40 transition-all"
              >
                <div className="relative h-44 overflow-hidden bg-surface-container-low">
                  <Image
                    src={resolveResearchCover(item)}
                    alt={item.title}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleSave(item)}
                      aria-label={isSaved ? "Remove from library" : "Save to library"}
                      className="w-8 h-8 rounded-full bg-black/55 backdrop-blur text-white flex items-center justify-center hover:bg-primary transition-colors"
                    >
                      <span className="material-symbols-outlined text-base">
                        {isSaved ? "bookmark_added" : "bookmark_add"}
                      </span>
                    </button>
                  </div>
                  <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
                    {item.tags.slice(0, 2).map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur text-white text-[10px] font-bold"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <Link
                      href={`/archive/${item.id}`}
                      className="font-headline font-bold text-base text-on-surface hover:text-primary transition-colors line-clamp-2"
                    >
                      {item.title}
                    </Link>
                    <p className="text-xs text-on-surface-variant mt-2 line-clamp-3">
                      {item.summaryBn || item.abstract}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-outline-variant/15 flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant font-medium truncate">
                      {item.authorName}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="font-bold text-on-surface-variant hover:text-primary"
                      >
                        Preview
                      </button>
                      <Link
                        href={`/archive/${item.id}`}
                        className="font-bold text-primary hover:underline"
                      >
                        Read →
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="p-4 sm:p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-primary/40 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={`/archive/${item.id}`}
                  className="font-headline font-bold text-base text-on-surface hover:text-primary transition-colors"
                >
                  {item.title}
                </Link>
                <p className="text-xs text-on-surface-variant mt-1 line-clamp-2">
                  {item.summaryBn || item.abstract}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-on-surface-variant">
                  <span>{item.authorName}</span>
                  <span>·</span>
                  <span>{item.publishedAt.slice(0, 10)}</span>
                  {item.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void toggleSave(item)}
                  className="px-3 py-2 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface"
                >
                  {savedIds.has(item.id) ? "Saved" : "Save"}
                </button>
                <Link
                  href={`/archive/${item.id}`}
                  className="px-3.5 py-2 rounded-xl bg-primary text-on-primary-container text-xs font-bold"
                >
                  Read
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Quick Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
          role="dialog"
          aria-modal="true"
          aria-label={previewItem.title}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto custom-scrollbar rounded-2xl bg-surface-container border border-outline-variant/30 shadow-2xl p-6 space-y-5 animate-okkhor-slide-up"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  Quick Monograph Preview
                </span>
                <h2 className="font-headline text-xl font-extrabold text-on-surface mt-1">
                  {previewItem.title}
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  {previewItem.authorName} · {previewItem.publishedAt.slice(0, 10)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {previewItem.summaryBn && (
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
                <div className="text-[11px] font-bold uppercase tracking-wider text-tertiary mb-1.5">
                  বাংলা সারসংক্ষেপ
                </div>
                <p className="text-sm font-bangla text-on-surface leading-relaxed">
                  {previewItem.summaryBn}
                </p>
              </div>
            )}

            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">
                English Abstract
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                {previewItem.abstract}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant/20">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadResearchBibtex(previewItem);
                    showToast("Downloaded BibTeX citation.", "success");
                  }}
                  className="px-3 py-2 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface hover:text-primary"
                >
                  BibTeX
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadResearchMonographHtml(previewItem);
                    showToast("Downloaded printable monograph HTML.", "success");
                  }}
                  className="px-3 py-2 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface hover:text-primary"
                >
                  Printable HTML
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(buildResearchBibtex(previewItem));
                    showToast("Copied BibTeX citation to clipboard.", "info");
                  }}
                  className="px-3 py-2 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface hover:text-primary"
                >
                  Copy Citation
                </button>
              </div>

              <Link
                href={`/archive/${previewItem.id}`}
                className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
              >
                Open Full Reader →
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
