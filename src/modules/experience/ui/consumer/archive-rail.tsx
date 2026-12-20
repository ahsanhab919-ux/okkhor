"use client";

import Image from "next/image";
import React, { useCallback, useEffect, useRef, useState } from "react";

import { formatDisciplineLabel } from "./discipline-format";

/**
 * Local ports of the `okhor-new` archive primitives that this app does not have:
 * `HorizontalScrollControl`, `SmartImage`, `ThumbnailProgressOverlay`, `getEpisodeWatchStats`,
 * `isEpisodeWatched`, `getRelatedEpisodes`, `formatTimestamp` and `downloadEpisodeMonograph`,
 * plus the two composite pieces the Episodes screen builds from them: `ArchiveShowcaseCard`
 * and `ArchiveShelfRow`.
 *
 * These are kept in a single sibling module so the archive replica owns every symbol it needs
 * without leaking prototype-only components into the app's shared UI.
 */

export interface ArchiveSection {
  id: string;
  heading: string;
  body: string;
  banglaNote?: string;
  citation?: string;
}

/**
 * Episode-like view model built from a real published monograph plus its real published episode by
 * the archive adapter. Every attribute is a real field: `discipline` and `isFree` come from the
 * episode that explains the monograph, `duration`/`audioDurationSeconds` from the episode's real
 * runtime, and `date`/`publishedAtIso` from the monograph's real publish date. Nothing is derived
 * from the item id or its position in the list.
 */
export interface ArchiveEpisode {
  id: string;
  title: string;
  subtitle?: string;
  discipline: string;
  /** Human-readable runtime, present only when the published episode reports a real duration. */
  duration?: string;
  authors: string;
  scholarId: string;
  date: string;
  /** ISO publish date, used to rank New Releases and to sort by recency. */
  publishedAtIso: string;
  image: string;
  /** Real access level: `true` when the published episode is free to watch. */
  isFree: boolean;
  summary: string;
  keyTakeaways: string[];
  sections: ArchiveSection[];
  /** Real runtime in seconds; `0` means the runtime is unknown. */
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

const DEFAULT_COVER = "/images/archive-hero.webp";

/** Covers are authored at 1376×768; the CSS slot governs the rendered box, so these are hints. */
const COVER_WIDTH = 1376;
const COVER_HEIGHT = 768;
/** A rail card is 82vw on phones, half the rail on tablets, and a quarter of it on wide screens. */
const COVER_SIZES = "(max-width: 640px) 82vw, (max-width: 1280px) 46vw, 25vw";

/**
 * How long the pointer must rest on a card before its muted preview starts — Netflix's own hover
 * delay, so a cursor merely crossing a rail does not spawn a video on every card it passes.
 */
const HOVER_PREVIEW_DELAY_MS = 700;

/**
 * Whether the visitor has asked for reduced motion. A video that starts by itself is exactly the
 * kind of motion that preference is about, so the preview is skipped entirely when it is set.
 * Guarded because jsdom (the test environment) does not always implement `matchMedia`.
 */
function formatDiscipline(value: string): string {
  return formatDisciplineLabel(value);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function getThumbnailSeed(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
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
  const hasDuration = typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal > 0;

  if (!hasDuration) {
    // No known duration: never invent one. Report raw watched time with no percent/remaining.
    const unknownWatched =
      typeof watchedSeconds === "number" && watchedSeconds > 0 ? watchedSeconds : 0;
    return {
      watchedSeconds: unknownWatched,
      totalSeconds: 0,
      percent: 0,
      isCompleted: false,
      isInProgress: unknownWatched > 0,
      hasProgress: unknownWatched > 0,
      remainingMinutes: 0,
    };
  }

  const totalSeconds = Math.max(rawTotal, 1);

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

/** Ports `SmartImage` — a negotiated, sized cover that falls back to the archive hero art on error. */
export function SmartImage({
  src,
  alt,
  fallbackSrc = DEFAULT_COVER,
  className = "",
  style,
  sizes = COVER_SIZES,
}: {
  src: string;
  alt: string;
  fallbackSrc?: string;
  className?: string;
  style?: React.CSSProperties;
  sizes?: string;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  return (
    <Image
      src={errored ? fallbackSrc : src}
      alt={alt}
      width={COVER_WIDTH}
      height={COVER_HEIGHT}
      sizes={sizes}
      style={style}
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
            <h2 className="text-lg font-bold sm:text-xl sm:font-extrabold font-headline">{title}</h2>
            <span className="text-xs font-mono tabular-nums text-outline">
              {itemCount} {itemCount === 1 ? "title" : "titles"}
            </span>
          </div>
          {subtitle && <p className="text-xs text-on-surface-variant">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {showNavArrows && (
            <div
              className="hidden sm:flex items-center gap-1.5"
              role="group"
              aria-label={`${title} horizontal scroll controls`}
            >
              {totalPages > 1 && (
                <div className="hidden sm:flex items-center gap-1 mr-1" aria-label={`${title} pages`}>
                  {Array.from({ length: totalPages }).map((_, idx) => (
                    // The button box is the 24px target (WCAG 2.2 SC 2.5.8); only the inner span is
                    // the visible hairline dot, so enlarging the target does not enlarge the dot.
                    <button
                      key={idx}
                      type="button"
                      onClick={() => scrollToPage(idx)}
                      aria-label={`Slide ${title} to page ${idx + 1}`}
                      className="group h-11 min-w-6 flex items-center justify-center"
                    >
                      <span
                        className={`h-1.5 rounded-full transition-all ${
                          idx === pageIndex
                            ? "w-5 bg-primary"
                            : "w-1.5 bg-outline-variant group-hover:bg-outline"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => slideBy(-1)}
                disabled={!canScrollLeft}
                aria-label={`Scroll ${title} left`}
                className="w-11 h-11 rounded-lg bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <span className="material-symbols-outlined text-lg">chevron_left</span>
              </button>
              <button
                type="button"
                onClick={() => slideBy(1)}
                disabled={!canScrollRight}
                aria-label={`Scroll ${title} right`}
                className="w-11 h-11 rounded-lg bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-35 disabled:pointer-events-none transition-colors"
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
          className="flex gap-3 sm:gap-5 overflow-x-auto scroll-smooth snap-x snap-mandatory no-scrollbar pb-1"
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
      <strong>Published:</strong> ${escapeHtml(episode.date)}${episode.duration ? ` &nbsp;|&nbsp;\n      <strong>Length:</strong> ${escapeHtml(episode.duration)}` : ""}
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
  const text = `${episode.title} ${episode.subtitle ?? ""} ${episode.discipline}`.toLowerCase();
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

  const scored = allEpisodes
    .filter((ep) => ep.id !== current.id)
    .map((ep) => {
      const sameDiscipline = ep.discipline.toLowerCase() === currentDiscipline;
      const sameScholar = ep.scholarId === current.scholarId;

      let keywordOverlap = 0;
      const candidateTokens = extractTopicTokens(ep);
      for (const token of candidateTokens) {
        if (currentTokens.has(token)) {
          keywordOverlap += 1;
        }
      }

      const score =
        (sameDiscipline ? 60 : 0) +
        (sameScholar ? 12 : 0) +
        Math.min(15, keywordOverlap * 5);

      const matchReason = sameDiscipline
        ? `Same Discipline · ${ep.discipline}`
        : sameScholar
          ? `Same Scholar · ${ep.authors}`
          : `Related Topic · ${ep.discipline}`;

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
  /** 1-based Netflix-style outlined rank numeral (e.g. Trending Now 1..10). */
  rank?: number;
  /** True when the title is automatically ranked in the real most-watched set. */
  isTrending?: boolean;
  progressSeconds?: number;
  isSaved: boolean;
  isHelpful?: boolean;
  isOfflineCached: boolean;
  searchQuery?: string;
  showSummary?: boolean;
  isResumeCard?: boolean;
  /**
   * The browser-playable source for the hover preview. When set, resting the pointer on the card
   * for `HOVER_PREVIEW_DELAY_MS` fades in a muted, looping clip over the cover. Absent for episodes
   * that resolve to no directly playable file (an HLS ladder or a Stream asset needs the full
   * player's engine), so those cards keep their still cover rather than ship a second half-working
   * pipeline.
   */
  previewSrc?: string;
  onPlayClick: () => void;
  /**
   * Opens the Quick Preview dialog. Every card body activates this by default, because the dialog
   * owns the play, save, queue and offline actions the card would otherwise repeat. A
   * Continue Watching card (`isResumeCard`) is the exception: its body starts playback instead, so
   * the visitor resumes from the exact saved position.
   */
  onPreviewClick: () => void;
  onToggleSave: () => void;
  onToggleHelpful?: () => void;
  onDetailClick?: () => void;
  onClearProgress?: () => void;
}

export const ArchiveShowcaseCard: React.FC<ArchiveShowcaseCardProps> = ({
  episode,
  badgeText,
  badgeAccent = "default",
  rank,
  isTrending = false,
  progressSeconds,
  isSaved,
  isHelpful = false,
  isOfflineCached,
  searchQuery = "",
  showSummary = false,
  isResumeCard = false,
  previewSrc,
  onPlayClick,
  onPreviewClick,
  onToggleSave,
  onToggleHelpful,
  onDetailClick,
  onClearProgress,
}) => {
  const watchStats = getEpisodeWatchStats(episode, progressSeconds);
  const completed = watchStats.isCompleted;
  const hasProgress = watchStats.isInProgress;
  const progressPercent = watchStats.percent;
  const remainingMinutes = hasProgress ? watchStats.remainingMinutes : null;

  // Hover preview: a delayed, muted, looping clip over the cover. The timer and the element are both
  // cleared the moment the pointer leaves, so at most one card in a rail holds a video at a time.
  const [previewActive, setPreviewActive] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const previewTimerRef = useRef<number | null>(null);

  const cancelPreviewTimer = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const startPreview = useCallback(() => {
    if (!previewSrc || previewTimerRef.current !== null) {
      return;
    }

    if (prefersReducedMotion()) {
      return;
    }

    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      setPreviewActive(true);
    }, HOVER_PREVIEW_DELAY_MS);
  }, [previewSrc]);

  const stopPreview = useCallback(() => {
    cancelPreviewTimer();
    setPreviewActive(false);
    setPreviewReady(false);
  }, [cancelPreviewTimer]);

  // A card unmounted mid-hover (the rail scrolled, the dialog opened) must not leave a pending timer.
  useEffect(() => cancelPreviewTimer, [cancelPreviewTimer]);

  const accessChip = episode.isFree ? (
    <span className="shrink-0 rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] font-semibold text-on-surface-variant">
      Free to watch
    </span>
  ) : null;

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

  const hasRank = typeof rank === "number";

  const card = (
    <article
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
      className="group relative rounded-xl bg-surface-container border border-outline-variant/25 overflow-hidden hover:border-primary/50 focus-within:ring-2 focus-within:ring-primary transition-all duration-200 flex flex-col h-full min-w-0 flex-1"
    >
      <div className="aspect-[16/10] overflow-hidden relative bg-surface-container-low">
        <SmartImage
          src={episode.image}
          alt={episode.title}
          style={{ objectPosition: cropPosition }}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        {/* The hover preview sits under the tint wash and the action buttons, so the discipline
            gradient and every control stay legible while the clip plays. */}
        {previewActive && previewSrc ? (
          <video
            aria-hidden="true"
            autoPlay
            loop
            muted
            playsInline
            src={previewSrc}
            onPlaying={() => setPreviewReady(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
              previewReady ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}
        <div className={`absolute inset-0 bg-gradient-to-b ${disciplineWash} pointer-events-none`} />

        <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-1.25rem)] sm:max-w-[calc(100%-7.5rem)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand monogram */}
          <img
            alt=""
            aria-hidden="true"
            className="h-4 w-4 shrink-0 opacity-90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
            height={16}
            src="/brand/okkhor-mark-reverse.svg"
            width={16}
          />
          {isTrending ? (
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#0072d2] text-white text-[11px] font-bold uppercase tracking-wide shadow-sm">
              <span aria-hidden="true" className="material-symbols-outlined text-xs">
                local_fire_department
              </span>
              Trending
            </span>
          ) : (
            <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${badgeClass}`}>
              {badgeText ?? formatDiscipline(episode.discipline)}
            </span>
          )}
        </div>

        <div className="hidden sm:flex absolute top-2.5 right-2.5 z-10 items-center gap-1">
          {onDetailClick && (
            <button
              type="button"
              aria-label={`Open full paper for ${episode.title}`}
              title="Open full paper"
              onClick={(e) => {
                e.stopPropagation();
                onDetailClick();
              }}
              className="w-11 h-11 rounded-full bg-black/70 text-white hover:bg-primary hover:text-on-primary backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-sm">menu_book</span>
            </button>
          )}

          {onClearProgress && hasProgress && (
            <button
              type="button"
              aria-label={`Remove ${episode.title} from Continue Watching`}
              title="Remove from Continue Watching"
              onClick={(e) => {
                e.stopPropagation();
                onClearProgress();
              }}
              className="w-11 h-11 rounded-full bg-black/70 text-white hover:bg-error hover:text-on-error backdrop-blur-sm flex items-center justify-center transition-colors opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          )}

          {onToggleHelpful && (
            <button
              type="button"
              aria-label={
                isHelpful
                  ? `Remove helpful reaction from ${episode.title}`
                  : `Mark ${episode.title} as helpful`
              }
              aria-pressed={isHelpful}
              title={isHelpful ? "Marked helpful" : "Helpful"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleHelpful();
              }}
              className={`w-11 h-11 rounded-full backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isHelpful
                  ? "bg-primary text-on-primary"
                  : "bg-black/70 text-white hover:bg-primary hover:text-on-primary opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
              }`}
            >
              <span className={`material-symbols-outlined text-sm ${isHelpful ? "material-symbols-filled" : ""}`}>
                thumb_up
              </span>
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
            className={`w-11 h-11 rounded-full backdrop-blur-sm flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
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

        <button
          type="button"
          aria-label={hasProgress ? `Resume ${episode.title}` : `Watch ${episode.title}`}
          title={hasProgress ? "Resume in the player" : "Play"}
          onClick={(e) => {
            e.stopPropagation();
            onPlayClick();
          }}
          className="absolute bottom-3 right-2.5 z-10 w-9 h-9 rounded-full bg-black/80 text-white border border-white/25 backdrop-blur-sm flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:bg-primary hover:text-on-primary hover:border-primary transition-all duration-200 shadow-lg focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="material-symbols-outlined text-xl material-symbols-filled">play_arrow</span>
        </button>

        <ThumbnailProgressOverlay
          episode={episode}
          watchedSeconds={progressSeconds}
          statusPosition="bottom-left"
        />
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary truncate">
            <span>{formatDiscipline(episode.discipline)}</span>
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
            {/* The card body is the primary action. Most rails open the Quick Preview dialog — the
                dialog owns the play, save, queue and offline actions, so the card stays a
                preview surface. A Continue Watching card resumes playback instead, dropping the
                visitor back at the exact position they left off. The title is a real button
                stretched over the whole card by its `::after`, so it never wraps the remaining
                action buttons. */}
            <button
              type="button"
              onClick={isResumeCard ? onPlayClick : onPreviewClick}
              className="cursor-pointer text-left line-clamp-2 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
            >
              <HighlightedText text={episode.title} query={searchQuery} />
            </button>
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

        <div className="pt-2.5 border-t border-outline-variant/20 flex items-center justify-between text-xs text-on-surface-variant gap-2 tabular-nums">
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
                {progressPercent}% · {episode.duration ?? episode.date}
              </span>
              {accessChip}
            </>
          ) : completed ? (
            <>
              <span className="text-emerald-500 font-semibold flex items-center gap-1 truncate">
                <span className="material-symbols-outlined text-xs material-symbols-filled">
                  check_circle
                </span>
                Watched · {episode.duration ?? episode.date}
              </span>
              {accessChip}
            </>
          ) : (
            <>
              <span>{episode.duration ?? episode.date}</span>
              {accessChip}
            </>
          )}
        </div>
      </div>
    </article>
  );

  if (hasRank) {
    return (
      <div className="flex items-end h-full">
        <span
          aria-hidden="true"
          className="pointer-events-none relative z-10 -mr-3 mb-2 shrink-0 select-none font-headline text-7xl font-black leading-[0.82] tracking-tighter text-transparent [-webkit-text-stroke:3px_rgba(15,23,42,0.82)] dark:[-webkit-text-stroke:3px_rgba(255,255,255,0.88)] [filter:drop-shadow(0_2px_6px_rgba(0,0,0,0.22))] dark:[filter:drop-shadow(0_2px_6px_rgba(0,0,0,0.85))] sm:text-8xl"
        >
          {rank}
        </span>
        {card}
      </div>
    );
  }

  return card;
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
        className="shrink-0 w-[43%] min-w-[144px] sm:w-[calc((100%-1.25rem)/2)] sm:min-w-0 xl:w-[calc((100%-3.75rem)/4)] snap-start"
      >
        {renderCard(ep, idx)}
      </div>
    ))}
  </HorizontalScrollControl>
);
