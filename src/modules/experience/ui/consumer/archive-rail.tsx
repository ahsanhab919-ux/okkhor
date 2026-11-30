"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

/**
 * Local ports of the `okhor-new` archive primitives that this app does not have:
 * `HorizontalScrollControl`, `SmartImage`, `ThumbnailProgressOverlay`, `ThumbnailStatusBadge`,
 * `getEpisodeStatusBadge`, `getEpisodeWatchStats`, `isEpisodeWatched`, `getRelatedEpisodes`,
 * `formatTimestamp` and `downloadEpisodeMonograph`, plus the two composite pieces the Episodes
 * screen builds from them: `ArchiveShowcaseCard` and `ArchiveShelfRow`.
 *
 * These are kept in a single sibling module so the archive replica owns every symbol it needs
 * without leaking prototype-only components into the app's shared UI.
 */

export type ArchiveDifficulty = "Beginner" | "Intermediate" | "Advanced";

export interface ArchiveSection {
  id: string;
  heading: string;
  body: string;
  banglaNote?: string;
  citation?: string;
}

/** Episode-like view model synthesized from a real published monograph by the archive adapter. */
export interface ArchiveEpisode {
  id: string;
  title: string;
  subtitle?: string;
  discipline: string;
  category: string;
  duration: string;
  difficulty: ArchiveDifficulty;
  rating: number;
  authors: string;
  scholarId: string;
  date: string;
  reads: string;
  image: string;
  isFreeSample?: boolean;
  isLatest?: boolean;
  isExclusive?: boolean;
  isComingSoon?: boolean;
  releaseWindow?: string;
  summary: string;
  keyTakeaways: string[];
  sections: ArchiveSection[];
  audioDurationSeconds: number;
}

const THUMBNAIL_CROPS = [
  "center center",
  "25% 20%",
  "75% 30%",
  "30% 75%",
  "70% 70%",
  "50% 15%",
];

const DISCIPLINE_TINT_WASH: Record<string, string> = {
  "Computer Vision": "from-sky-950/50 via-transparent to-black/75",
  "Model Training": "from-indigo-950/55 via-transparent to-black/75",
  Genetics: "from-emerald-950/50 via-transparent to-black/75",
  "Edge Computing": "from-amber-950/50 via-transparent to-black/75",
  IoT: "from-teal-950/50 via-transparent to-black/75",
  CNNs: "from-blue-950/55 via-transparent to-black/75",
  LLMs: "from-violet-950/55 via-transparent to-black/75",
  Robotics: "from-orange-950/50 via-transparent to-black/75",
  "Deep Learning": "from-cyan-950/55 via-transparent to-black/75",
  Algorithm: "from-slate-900/55 via-transparent to-black/75",
  "Distributed Systems": "from-zinc-900/55 via-transparent to-black/75",
  "Nano Tech": "from-rose-950/50 via-transparent to-black/75",
  "Forgotten Gems": "from-amber-900/55 via-transparent to-black/75",
};

const DEFAULT_COVER = "/images/archive-hero.jpg";

export function getThumbnailSeed(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function parseReadCount(reads: string): number {
  const normalized = reads.trim().toLowerCase();
  if (normalized.endsWith("k")) {
    return parseFloat(normalized.slice(0, -1)) * 1000;
  }
  if (normalized.endsWith("m")) {
    return parseFloat(normalized.slice(0, -1)) * 1_000_000;
  }
  const numeric = parseFloat(normalized.replace(/,/g, ""));
  return Number.isNaN(numeric) ? 0 : numeric;
}

export function parseEpisodeDate(dateStr: string): number {
  const parsed = Date.parse(dateStr);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Ports `formatTimestamp` from `okhor-new/utils/fileExports`. */
export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export interface EpisodeWatchStats {
  watchedSeconds: number;
  totalSeconds: number;
  percent: number;
  isCompleted: boolean;
  isInProgress: boolean;
  hasProgress: boolean;
  remainingMinutes: number;
}

/** Ports `getEpisodeWatchStats` from `okhor-new/utils/watchProgress`. */
export function getEpisodeWatchStats(
  episodeOrDuration?: Pick<ArchiveEpisode, "audioDurationSeconds"> | number | null,
  watchedSeconds?: number,
): EpisodeWatchStats {
  const rawTotal =
    typeof episodeOrDuration === "number"
      ? episodeOrDuration
      : episodeOrDuration?.audioDurationSeconds;
  const totalSeconds = Math.max(rawTotal || 600, 1);

  const safeWatched =
    typeof watchedSeconds === "number" && watchedSeconds > 0
      ? Math.min(watchedSeconds, totalSeconds)
      : 0;

  const isCompleted = safeWatched > 0 && safeWatched >= totalSeconds - 5;
  const isInProgress = safeWatched > 0 && !isCompleted;
  const rawPercent = safeWatched > 0 ? Math.round((safeWatched / totalSeconds) * 100) : 0;
  const percent = isCompleted
    ? 100
    : isInProgress
      ? Math.min(99, Math.max(4, rawPercent))
      : 0;
  const remainingMinutes = isInProgress
    ? Math.max(1, Math.ceil((totalSeconds - safeWatched) / 60))
    : 0;

  return {
    watchedSeconds: safeWatched,
    totalSeconds,
    percent,
    isCompleted,
    isInProgress,
    hasProgress: isInProgress || isCompleted,
    remainingMinutes,
  };
}

/** Ports `isEpisodeWatched` from `okhor-new/utils/watchProgress`. */
export function isEpisodeWatched(
  ep?: Pick<ArchiveEpisode, "audioDurationSeconds"> | null,
  watchedSeconds?: number,
): boolean {
  return getEpisodeWatchStats(ep, watchedSeconds).isCompleted;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegExp(trimmed)})`, "gi"));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
          <mark
            key={idx}
            className="bg-primary/25 text-on-surface rounded px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

export type ThumbnailReleaseStatus = "exclusive" | "coming-soon";

/** Ports `getEpisodeStatusBadge` from `okhor-new/components/ThumbnailStatusBadge`. */
export function getEpisodeStatusBadge(
  episode?: Pick<ArchiveEpisode, "isExclusive" | "isComingSoon" | "releaseWindow"> | null,
): { status: ThumbnailReleaseStatus; releaseWindow?: string } | null {
  if (!episode) return null;
  if (episode.isComingSoon) {
    return { status: "coming-soon", releaseWindow: episode.releaseWindow };
  }
  if (episode.isExclusive) {
    return { status: "exclusive" };
  }
  return null;
}

/** Ports `ThumbnailStatusBadge` from `okhor-new/components/ThumbnailStatusBadge`. */
export function ThumbnailStatusBadge({
  status,
  releaseWindow,
  showReleaseWindow = false,
  compact = false,
  className = "",
}: {
  status: ThumbnailReleaseStatus;
  releaseWindow?: string;
  showReleaseWindow?: boolean;
  compact?: boolean;
  className?: string;
}) {
  if (status === "coming-soon") {
    return (
      <span
        title={releaseWindow ? `Premiering ${releaseWindow}` : "Coming Soon to Okkhor"}
        className={`inline-flex items-center gap-1 rounded bg-indigo-600/95 text-white border border-indigo-300/40 backdrop-blur-sm font-extrabold uppercase tracking-wider shadow-md select-none ${
          compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
        } ${className}`}
      >
        <span
          className={`material-symbols-outlined shrink-0 ${
            compact ? "text-[11px]" : "text-[12px]"
          }`}
        >
          upcoming
        </span>
        <span>
          Coming Soon{showReleaseWindow && releaseWindow ? ` · ${releaseWindow}` : ""}
        </span>
      </span>
    );
  }

  return (
    <span
      title="Okkhor Exclusive Monograph"
      className={`inline-flex items-center gap-1 rounded bg-amber-400 text-slate-950 border border-amber-200/70 font-extrabold uppercase tracking-wider shadow-md select-none ${
        compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
      } ${className}`}
    >
      <span
        className={`material-symbols-outlined material-symbols-filled shrink-0 ${
          compact ? "text-[11px]" : "text-[12px]"
        }`}
      >
        workspace_premium
      </span>
      <span>Exclusive</span>
    </span>
  );
}

/** Ports `SmartImage` — a plain `<img>` that falls back to the archive hero art on error. */
export function SmartImage({
  src,
  alt,
  fallbackSrc = DEFAULT_COVER,
  className = "",
  ...rest
}: React.ImgHTMLAttributes<HTMLImageElement> & {
  src: string;
  alt: string;
  fallbackSrc?: string;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={errored ? fallbackSrc : src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
}

/** Ports `ThumbnailProgressOverlay` from `okhor-new/components/ThumbnailProgressOverlay`. */
export function ThumbnailProgressOverlay({
  episode,
  totalSeconds,
  watchedSeconds,
  showStatusTag = true,
  statusPosition = "bottom-left",
  barHeightClass = "h-1.5",
  className = "",
}: {
  episode?: Pick<ArchiveEpisode, "audioDurationSeconds"> | null;
  totalSeconds?: number;
  watchedSeconds?: number;
  showStatusTag?: boolean;
  statusPosition?: "bottom-left" | "bottom-right";
  barHeightClass?: string;
  className?: string;
}) {
  const stats = getEpisodeWatchStats(episode ?? totalSeconds, watchedSeconds);
  if (!stats.hasProgress) return null;

  const posClass =
    statusPosition === "bottom-right" ? "bottom-2.5 right-2.5" : "bottom-2.5 left-2.5";

  return (
    <>
      {showStatusTag && (
        <div
          aria-hidden="true"
          className={`absolute ${posClass} z-10 pointer-events-none inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-sm border border-white/15 text-[10px] font-bold leading-none text-white tabular-nums shadow-sm ${className}`}
        >
          {stats.isCompleted ? (
            <>
              <span className="material-symbols-outlined text-[12px] text-emerald-400 material-symbols-filled">
                check_circle
              </span>
              <span className="text-emerald-300">Watched</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
              <span>{stats.percent}%</span>
            </>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={stats.percent}
        aria-label={
          stats.isCompleted
            ? "Watched 100%"
            : `${stats.percent}% watched, ${stats.remainingMinutes} min left`
        }
        className={`absolute inset-x-0 bottom-0 ${barHeightClass} bg-black/75 z-10 pointer-events-none overflow-hidden`}
      >
        <div
          className={`h-full transition-all duration-300 ${
            stats.isCompleted ? "bg-emerald-500" : "bg-primary"
          }`}
          style={{ width: `${stats.percent}%` }}
        />
      </div>
    </>
  );
}

/** Ports `HorizontalScrollControl` from `okhor-new/components/HorizontalScrollControl`. */
export function HorizontalScrollControl({
  title,
  subtitle,
  itemCount,
  headerRight,
  sectionRef,
  className = "",
  children,
}: {
  title: string;
  subtitle?: string;
  itemCount: number;
  headerRight?: React.ReactNode;
  sectionRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  children: React.ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(itemCount > 4);
  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(Math.max(1, Math.ceil(itemCount / 4)));

  const syncScrollMetrics = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(maxScroll - el.scrollLeft > 8);

    const stepWidth = Math.max(1, el.clientWidth * 0.92);
    const pages = maxScroll <= 8 ? 1 : Math.max(2, Math.round(maxScroll / stepWidth) + 1);
    setTotalPages(pages);

    if (maxScroll <= 8) {
      setPageIndex(0);
    } else {
      const ratio = el.scrollLeft / maxScroll;
      setPageIndex(Math.min(pages - 1, Math.round(ratio * (pages - 1))));
    }
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    syncScrollMetrics();
    const rafId = window.requestAnimationFrame(syncScrollMetrics);

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncScrollMetrics())
        : null;
    ro?.observe(el);
    window.addEventListener("resize", syncScrollMetrics);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener("resize", syncScrollMetrics);
    };
  }, [itemCount, syncScrollMetrics]);

  const slideBy = useCallback((direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;

    const firstChild = el.firstElementChild as HTMLElement | null;
    const cardStep = firstChild ? firstChild.offsetWidth + 20 : 280;
    const visibleStep = Math.max(cardStep, Math.round(el.clientWidth * 0.96));
    el.scrollBy({ left: direction * visibleStep, behavior: "smooth" });
  }, []);

  const scrollToPage = useCallback(
    (targetPage: number) => {
      const el = trackRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      const targetLeft = totalPages <= 1 ? 0 : (targetPage / (totalPages - 1)) * maxScroll;
      el.scrollTo({ left: targetLeft, behavior: "smooth" });
    },
    [totalPages],
  );

  const showNavArrows = canScrollLeft || canScrollRight || itemCount > 4;

  return (
    <section ref={sectionRef as React.RefObject<HTMLElement>} className={`space-y-4 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-extrabold font-headline">{title}</h2>
            <span className="text-[11px] font-mono tabular-nums text-outline">
              {itemCount} {itemCount === 1 ? "title" : "titles"}
            </span>
          </div>
          {subtitle && <p className="text-xs text-on-surface-variant">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {showNavArrows && (
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label={`${title} horizontal scroll controls`}
            >
              {totalPages > 1 && (
                <div className="hidden sm:flex items-center gap-1 mr-1" aria-label={`${title} pages`}>
                  {Array.from({ length: totalPages }).map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => scrollToPage(idx)}
                      aria-label={`Slide ${title} to page ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === pageIndex ? "w-5 bg-primary" : "w-1.5 bg-outline-variant hover:bg-outline"
                      }`}
                    />
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => slideBy(-1)}
                disabled={!canScrollLeft}
                aria-label={`Scroll ${title} left`}
                className="w-8 h-8 rounded-lg bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <span className="material-symbols-outlined text-lg">chevron_left</span>
              </button>
              <button
                type="button"
                onClick={() => slideBy(1)}
                disabled={!canScrollRight}
                aria-label={`Scroll ${title} right`}
                className="w-8 h-8 rounded-lg bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <span className="material-symbols-outlined text-lg">chevron_right</span>
              </button>
            </div>
          )}

          {headerRight}
        </div>
      </div>

      <div
        className="relative group/rail"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" && canScrollLeft) {
            e.preventDefault();
            slideBy(-1);
          } else if (e.key === "ArrowRight" && canScrollRight) {
            e.preventDefault();
            slideBy(1);
          }
        }}
      >
        {canScrollLeft && (
          <>
            <div className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-surface via-surface/65 to-transparent z-10" />
            <button
              type="button"
              onClick={() => slideBy(-1)}
              aria-label={`Previous ${title} videos`}
              className="hidden sm:flex absolute left-2 top-[34%] -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-surface-container-high/95 border border-outline-variant/50 text-on-surface shadow-xl backdrop-blur-md items-center justify-center hover:bg-primary hover:text-on-primary hover:border-primary transition-all"
            >
              <span className="material-symbols-outlined text-2xl">chevron_left</span>
            </button>
          </>
        )}

        {canScrollRight && (
          <>
            <div className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-surface via-surface/65 to-transparent z-10" />
            <button
              type="button"
              onClick={() => slideBy(1)}
              aria-label={`Next ${title} videos`}
              className="hidden sm:flex absolute right-2 top-[34%] -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-surface-container-high/95 border border-outline-variant/50 text-on-surface shadow-xl backdrop-blur-md items-center justify-center hover:bg-primary hover:text-on-primary hover:border-primary transition-all"
            >
              <span className="material-symbols-outlined text-2xl">chevron_right</span>
            </button>
          </>
        )}

        <div
          ref={trackRef}
          onScroll={syncScrollMetrics}
          className="flex gap-5 overflow-x-auto scroll-smooth snap-x snap-mandatory no-scrollbar pb-1"
        >
          {children}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------------
 * downloadEpisodeMonograph — ports the section-based printable export from
 * `okhor-new/utils/fileExports`.
 * ---------------------------------------------------------------------------------------------- */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadEpisodeMonograph(episode: ArchiveEpisode): void {
  const sectionsHtml = episode.sections
    .map(
      (sec, idx) => `
      <section style="margin-top:24px;padding:18px 20px;border:1px solid #d5dbe6;border-radius:10px;background:#fafbfe;">
        <h2 style="margin:0 0 8px 0;font-size:17px;color:#111827;">${idx + 1}. ${escapeHtml(sec.heading)}</h2>
        <p style="margin:0;font-size:14px;line-height:1.7;color:#334155;">${escapeHtml(sec.body)}</p>
        ${
          sec.banglaNote
            ? `<p style="margin:12px 0 0 0;padding-top:10px;border-top:1px solid #e2e8f0;font-size:14px;color:#9a3412;">${escapeHtml(sec.banglaNote)}</p>`
            : ""
        }
        ${
          sec.citation
            ? `<p style="margin:8px 0 0 0;font-size:11px;font-family:monospace;color:#64748b;">Citation: ${escapeHtml(sec.citation)}</p>`
            : ""
        }
      </section>`,
    )
    .join("");

  const takeawaysHtml = episode.keyTakeaways
    .map((item) => `<li style="margin-bottom:6px;">${escapeHtml(item)}</li>`)
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(episode.title)} | Okkhor Archive</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 820px; margin: 40px auto; padding: 0 24px 60px; color: #0f172a; }
    @media print { body { margin: 16px auto; } }
  </style>
</head>
<body>
  <header style="border-bottom:2px solid #1d4ed8;padding-bottom:16px;margin-bottom:24px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#1d4ed8;">
      Okkhor Library • ${escapeHtml(episode.discipline)}
    </div>
    <h1 style="margin:8px 0 6px 0;font-size:28px;line-height:1.2;">${escapeHtml(episode.title)}</h1>
    <div style="font-size:13px;color:#475569;">
      <strong>Authors:</strong> ${escapeHtml(episode.authors)} &nbsp;|&nbsp;
      <strong>Published:</strong> ${escapeHtml(episode.date)} &nbsp;|&nbsp;
      <strong>Length:</strong> ${escapeHtml(episode.duration)}
    </div>
  </header>
  <section style="background:#f1f5f9;padding:16px 20px;border-radius:10px;">
    <h2 style="margin:0 0 8px 0;font-size:13px;text-transform:uppercase;letter-spacing:0.12em;color:#334155;">Executive Summary</h2>
    <p style="margin:0;font-size:14px;line-height:1.7;color:#1e293b;">${escapeHtml(episode.summary)}</p>
  </section>
  ${
    takeawaysHtml
      ? `<section style="margin-top:20px;">
          <h2 style="margin:0 0 8px 0;font-size:15px;color:#0f172a;">Key Scholarly Takeaways</h2>
          <ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;color:#334155;">${takeawaysHtml}</ul>
        </section>`
      : ""
  }
  ${sectionsHtml}
  <footer style="margin-top:36px;padding-top:14px;border-top:1px solid #cbd5e1;font-size:11px;color:#64748b;">
    Exported from Okkhor Digital Archive on ${new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    })}. Print or Save as PDF from your browser if needed.
  </footer>
</body>
</html>`;

  downloadFile(`${slugify(episode.title)}.html`, html, "text/html;charset=utf-8");
}

/* ------------------------------------------------------------------------------------------------
 * getRelatedEpisodes — ports `okhor-new/utils/recommendations`.
 * ---------------------------------------------------------------------------------------------- */

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "over",
  "across",
  "via",
  "under",
  "modern",
  "beyond",
  "new",
  "high",
  "scale",
  "study",
  "models",
  "model",
]);

function extractTopicTokens(episode: ArchiveEpisode): Set<string> {
  const text = `${episode.title} ${episode.subtitle ?? ""} ${episode.discipline} ${episode.category}`.toLowerCase();
  const tokens = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return new Set(tokens);
}

export interface RelatedEpisodeSuggestion {
  episode: ArchiveEpisode;
  matchReason: string;
}

export function getRelatedEpisodes(
  current: ArchiveEpisode,
  allEpisodes: ArchiveEpisode[],
  limit = 6,
): RelatedEpisodeSuggestion[] {
  const currentTokens = extractTopicTokens(current);
  const currentDiscipline = current.discipline.toLowerCase();
  const currentCategory = current.category.toLowerCase();

  const scored = allEpisodes
    .filter((ep) => ep.id !== current.id)
    .map((ep) => {
      const sameDiscipline = ep.discipline.toLowerCase() === currentDiscipline;
      const sameCategory = ep.category.toLowerCase() === currentCategory;
      const sameScholar = ep.scholarId === current.scholarId;
      const sameDifficulty = ep.difficulty === current.difficulty;

      let keywordOverlap = 0;
      const candidateTokens = extractTopicTokens(ep);
      for (const token of candidateTokens) {
        if (currentTokens.has(token)) {
          keywordOverlap += 1;
        }
      }

      const score =
        (sameDiscipline ? 60 : 0) +
        (sameCategory ? 24 : 0) +
        (sameScholar ? 12 : 0) +
        (sameDifficulty ? 6 : 0) +
        Math.min(15, keywordOverlap * 5) +
        ep.rating * 1.5 +
        Math.min(3, Math.log10(Math.max(10, parseReadCount(ep.reads))));

      const matchReason = sameDiscipline
        ? `Same Discipline · ${ep.discipline}`
        : sameCategory
          ? `Related Field · ${ep.category}`
          : sameScholar
            ? `Same Scholar · ${ep.authors}`
            : `${ep.discipline} · ${ep.category}`;

      return { episode: ep, score, matchReason };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(({ episode, matchReason }) => ({ episode, matchReason }));
}

/* ------------------------------------------------------------------------------------------------
 * ArchiveShowcaseCard + ArchiveShelfRow — the archive's card and rail composites.
 * ---------------------------------------------------------------------------------------------- */

export interface ArchiveShowcaseCardProps {
  episode: ArchiveEpisode;
  badgeText?: string;
  badgeAccent?: "default" | "primary" | "tertiary";
  progressSeconds?: number;
  isSaved: boolean;
  isQueued: boolean;
  isOfflineCached: boolean;
  isReminderSet?: boolean;
  searchQuery?: string;
  showSummary?: boolean;
  isResumeCard?: boolean;
  onCardClick: () => void;
  onPlayClick: () => void;
  onPreviewClick: () => void;
  onToggleSave: () => void;
  onToggleQueue: () => void;
  onToggleOffline: () => void;
  onToggleReminder?: () => void;
  onDetailClick?: () => void;
  onClearProgress?: () => void;
}

export const ArchiveShowcaseCard: React.FC<ArchiveShowcaseCardProps> = ({
  episode,
  badgeText,
  badgeAccent = "default",
  progressSeconds,
  isSaved,
  isQueued,
  isOfflineCached,
  isReminderSet = false,
  searchQuery = "",
  showSummary = false,
  isResumeCard = false,
  onCardClick,
  onPlayClick,
  onPreviewClick,
  onToggleSave,
  onToggleQueue,
  onToggleOffline,
  onToggleReminder,
  onDetailClick,
  onClearProgress,
}) => {
  const statusBadge = getEpisodeStatusBadge(episode);
  const watchStats = getEpisodeWatchStats(episode, progressSeconds);
  const completed = watchStats.isCompleted;
  const hasProgress = watchStats.isInProgress;
  const progressPercent = watchStats.percent;
  const remainingMinutes = hasProgress ? watchStats.remainingMinutes : null;

  const seed = getThumbnailSeed(episode.id);
  const cropPosition = THUMBNAIL_CROPS[seed % THUMBNAIL_CROPS.length];
  const disciplineWash =
    DISCIPLINE_TINT_WASH[episode.discipline] ?? "from-black/30 via-transparent to-black/70";

  const badgeClass =
    badgeAccent === "primary"
      ? "bg-primary text-on-primary"
      : badgeAccent === "tertiary"
        ? "bg-tertiary text-on-tertiary"
        : "bg-black/75 text-white backdrop-blur-sm";

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onCardClick();
    }
  };

  return (
    <article
      tabIndex={0}
      onClick={onCardClick}
      onKeyDown={handleCardKeyDown}
      aria-label={`${episode.title} — ${episode.discipline}`}
      className="group cursor-pointer rounded-xl bg-surface-container border border-outline-variant/25 overflow-hidden hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all duration-200 flex flex-col h-full"
    >
      <div className="aspect-[16/10] overflow-hidden relative bg-surface-container-low">
        <SmartImage
          src={episode.image}
          alt={episode.title}
          style={{ objectPosition: cropPosition }}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className={`absolute inset-0 bg-gradient-to-b ${disciplineWash} pointer-events-none`} />

        <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-7.5rem)]">
          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}>
            {badgeText ?? episode.discipline}
          </span>
          {statusBadge && (
            <ThumbnailStatusBadge status={statusBadge.status} releaseWindow={statusBadge.releaseWindow} />
          )}
        </div>

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
          {onDetailClick && (
            <button
              type="button"
              aria-label={`Open full paper for ${episode.title}`}
              title="Open full paper"
              onClick={(e) => {
                e.stopPropagation();
                onDetailClick();
              }}
              className="w-7 h-7 rounded-full bg-black/70 text-white hover:bg-primary hover:text-on-primary backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-sm">menu_book</span>
            </button>
          )}

          <button
            type="button"
            aria-label={`Quick preview ${episode.title}`}
            title="Quick preview"
            onClick={(e) => {
              e.stopPropagation();
              onPreviewClick();
            }}
            className="w-7 h-7 rounded-full bg-black/70 text-white hover:bg-primary hover:text-on-primary backdrop-blur-sm flex items-center justify-center transition-colors opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="material-symbols-outlined text-sm">visibility</span>
          </button>

          <button
            type="button"
            aria-label={
              isQueued
                ? `Remove ${episode.title} from Up Next`
                : `Add ${episode.title} to Up Next`
            }
            aria-pressed={isQueued}
            title={isQueued ? "In Up Next" : "Add to Up Next"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleQueue();
            }}
            className={`w-7 h-7 rounded-full backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isQueued
                ? "bg-tertiary text-on-tertiary"
                : "bg-black/70 text-white hover:bg-primary hover:text-on-primary opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
            }`}
          >
            <span className="material-symbols-outlined text-sm">
              {isQueued ? "playlist_add_check" : "playlist_add"}
            </span>
          </button>

          <button
            type="button"
            aria-label={
              isOfflineCached
                ? `Remove offline copy of ${episode.title}`
                : `Download ${episode.title} for offline reading`
            }
            aria-pressed={isOfflineCached}
            title={isOfflineCached ? "Available Offline (Click to remove)" : "Save for Offline Viewing"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleOffline();
            }}
            className={`w-7 h-7 rounded-full backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isOfflineCached
                ? "bg-emerald-500/90 text-white"
                : "bg-black/70 text-white hover:bg-primary hover:text-on-primary opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
            }`}
          >
            <span className="material-symbols-outlined text-sm">
              {isOfflineCached ? "offline_pin" : "download_for_offline"}
            </span>
          </button>

          {onClearProgress && hasProgress && (
            <button
              type="button"
              aria-label={`Remove ${episode.title} from Continue Watching`}
              title="Remove from Continue Watching"
              onClick={(e) => {
                e.stopPropagation();
                onClearProgress();
              }}
              className="w-7 h-7 rounded-full bg-black/70 text-white hover:bg-error hover:text-on-error backdrop-blur-sm flex items-center justify-center transition-colors opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          )}

          <button
            type="button"
            aria-label={
              isSaved ? `Remove ${episode.title} from My Library` : `Save ${episode.title} to My Library`
            }
            aria-pressed={isSaved}
            title={isSaved ? "Saved in My Library" : "Save to My Library"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave();
            }}
            className={`w-7 h-7 rounded-full backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isSaved
                ? "bg-primary text-on-primary"
                : "bg-black/70 text-white hover:bg-primary hover:text-on-primary"
            }`}
          >
            <span className={`material-symbols-outlined text-sm ${isSaved ? "material-symbols-filled" : ""}`}>
              {isSaved ? "bookmark_added" : "bookmark_add"}
            </span>
          </button>
        </div>

        {episode.isComingSoon && onToggleReminder ? (
          <button
            type="button"
            aria-label={
              isReminderSet
                ? `Remove premiere reminder for ${episode.title}`
                : `Notify me when ${episode.title} premieres`
            }
            aria-pressed={isReminderSet}
            title={
              isReminderSet
                ? `Reminder set (${episode.releaseWindow ?? "Upcoming"})`
                : `Notify me (${episode.releaseWindow ?? "Coming Soon"})`
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder();
            }}
            className={`absolute bottom-3 right-2.5 w-9 h-9 rounded-full border backdrop-blur-sm flex items-center justify-center transition-all duration-200 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isReminderSet
                ? "bg-indigo-600 text-white border-indigo-300/60 opacity-100"
                : "bg-black/80 text-white border-white/25 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:bg-indigo-600 hover:border-indigo-400"
            }`}
          >
            <span className={`material-symbols-outlined text-lg ${isReminderSet ? "material-symbols-filled" : ""}`}>
              {isReminderSet ? "notifications_active" : "notifications"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            aria-label={hasProgress ? `Resume ${episode.title}` : `Watch ${episode.title}`}
            title={hasProgress ? "Resume in the player" : "Play"}
            onClick={(e) => {
              e.stopPropagation();
              onPlayClick();
            }}
            className="absolute bottom-3 right-2.5 w-9 h-9 rounded-full bg-black/80 text-white border border-white/25 backdrop-blur-sm flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:bg-primary hover:text-on-primary hover:border-primary transition-all duration-200 shadow-lg focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="material-symbols-outlined text-xl material-symbols-filled">play_arrow</span>
          </button>
        )}

        <ThumbnailProgressOverlay
          episode={episode}
          watchedSeconds={progressSeconds}
          statusPosition="bottom-left"
        />
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary truncate">
            <span>{episode.discipline}</span>
            <span aria-hidden="true" className="text-outline">
              ·
            </span>
            <span className="text-on-surface-variant font-medium">{episode.difficulty}</span>
            {completed && (
              <>
                <span aria-hidden="true" className="text-outline">
                  ·
                </span>
                <span className="text-emerald-500 font-semibold">Watched</span>
              </>
            )}
            {isOfflineCached && (
              <>
                <span aria-hidden="true" className="text-outline">
                  ·
                </span>
                <span className="text-emerald-500 font-semibold">Offline</span>
              </>
            )}
          </div>
          <h3 className="font-headline font-bold text-sm text-on-surface leading-snug line-clamp-2 min-h-[2.5rem] group-hover:text-primary transition-colors">
            <HighlightedText text={episode.title} query={searchQuery} />
          </h3>
          {showSummary ? (
            <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">
              <HighlightedText text={episode.summary} query={searchQuery} />
            </p>
          ) : (
            <p className="text-xs text-on-surface-variant truncate">
              <HighlightedText text={episode.authors} query={searchQuery} />
            </p>
          )}
        </div>

        <div className="pt-2.5 border-t border-outline-variant/20 flex items-center justify-between text-[11px] text-on-surface-variant gap-2 tabular-nums">
          {isResumeCard && hasProgress ? (
            <>
              <span className="text-primary font-semibold flex items-center gap-1 truncate">
                <span className="material-symbols-outlined text-xs">play_circle</span>
                Resume {formatTimestamp(watchStats.watchedSeconds)}
              </span>
              <span className="shrink-0 font-mono text-on-surface-variant">{remainingMinutes}m left</span>
            </>
          ) : hasProgress ? (
            <>
              <span className="text-primary font-semibold truncate">
                {progressPercent}% · {episode.duration}
              </span>
              <span className="shrink-0">{episode.reads} reads</span>
            </>
          ) : completed ? (
            <>
              <span className="text-emerald-500 font-semibold flex items-center gap-1 truncate">
                <span className="material-symbols-outlined text-xs material-symbols-filled">
                  check_circle
                </span>
                Watched · {episode.duration}
              </span>
              <span className="shrink-0">{episode.rating.toFixed(1)} ★</span>
            </>
          ) : episode.isComingSoon ? (
            <>
              <span className="text-indigo-400 font-semibold flex items-center gap-1 truncate">
                <span className="material-symbols-outlined text-xs">schedule</span>
                {episode.releaseWindow ? `Premiering ${episode.releaseWindow}` : "Upcoming"} ·{" "}
                {episode.duration}
              </span>
              <span className="shrink-0 font-semibold">{isReminderSet ? "Reminder Set" : "Preview"}</span>
            </>
          ) : (
            <>
              <span>
                {episode.duration} · {episode.rating.toFixed(1)} ★
              </span>
              <span className={episode.isExclusive ? "text-amber-400 font-semibold" : undefined}>
                {episode.isExclusive ? "Exclusive" : `${episode.reads} reads`}
              </span>
            </>
          )}
        </div>
      </div>
    </article>
  );
};

export interface ArchiveShelfRowProps {
  title: string;
  subtitle: string;
  episodes: ArchiveEpisode[];
  headerRight?: React.ReactNode;
  sectionRef?: React.RefObject<HTMLElement | null>;
  renderCard: (ep: ArchiveEpisode, index: number) => React.ReactNode;
}

export const ArchiveShelfRow: React.FC<ArchiveShelfRowProps> = ({
  title,
  subtitle,
  episodes,
  headerRight,
  sectionRef,
  renderCard,
}) => (
  <HorizontalScrollControl
    title={title}
    subtitle={subtitle}
    itemCount={episodes.length}
    headerRight={headerRight}
    sectionRef={sectionRef}
  >
    {episodes.map((ep, idx) => (
      <div
        key={ep.id}
        className="shrink-0 w-[82%] sm:w-[calc((100%-1.25rem)/2)] xl:w-[calc((100%-3.75rem)/4)] snap-start"
      >
        {renderCard(ep, idx)}
      </div>
    ))}
  </HorizontalScrollControl>
);
