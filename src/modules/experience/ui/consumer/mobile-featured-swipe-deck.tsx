"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ArchiveEpisode } from "./archive-rail";
import { formatDisciplineLabel } from "./discipline-format";

const SWIPE_THRESHOLD_PX = 80;
const TAP_SLOP_PX = 10;
const MOBILE_PREVIEW_SETTLE_MS = 600;

function shouldSkipMobilePreview(): boolean {
  if (typeof window === "undefined") return true;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return true;
  }
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return Boolean(nav.connection?.saveData);
}

export interface MobileFeaturedSwipeDeckProps {
  episodes: ArchiveEpisode[];
  savedIds: ReadonlySet<string>;
  trendingIds?: ReadonlySet<string>;
  /** Optional resolver returning a progressive preview video URL for an episode when available. */
  getPreviewSrc?: (episodeId: string) => string | undefined;
  onWatch: (episodeId: string) => void;
  onSave: (episode: ArchiveEpisode) => void;
}

/**
 * Mobile-only (`md:hidden`) Tinder-style discovery deck for Featured Monographs.
 * Channels short-form swipe muscle memory into intentional research discovery across all episodes:
 * - Swipe Right (or Save): saves monograph to My Library and advances.
 * - Swipe Left (or Next): skips to the next monograph cleanly (reversible via Undo).
 * - Tap card (or Watch): 1-tap straight into the Episode Player.
 */
export function MobileFeaturedSwipeDeck({
  episodes,
  savedIds,
  trendingIds,
  getPreviewSrc,
  onWatch,
  onSave,
}: MobileFeaturedSwipeDeckProps) {
  const [deckOrder, setDeckOrder] = useState<string[]>(() => episodes.map((ep) => ep.id));
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<"left" | "right" | null>(null);
  const [previewActive, setPreviewActive] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);

  const pointerStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  // Sync deck when the underlying episode list changes (e.g. Load more monographs).
  useEffect(() => {
    setDeckOrder((prev) => {
      const existing = new Set(prev);
      const valid = prev.filter((id) => episodes.some((ep) => ep.id === id));
      const added = episodes.filter((ep) => !existing.has(ep.id)).map((ep) => ep.id);
      if (valid.length === prev.length && added.length === 0) return prev;
      return [...valid, ...added];
    });
  }, [episodes]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  const byId = useMemo(() => new Map(episodes.map((ep) => [ep.id, ep])), [episodes]);
  const deckEpisodes = useMemo(
    () => deckOrder.map((id) => byId.get(id)).filter((ep): ep is ArchiveEpisode => Boolean(ep)),
    [deckOrder, byId],
  );

  const current = deckEpisodes[index] ?? null;
  const next = deckEpisodes[index + 1] ?? null;
  const total = deckEpisodes.length;
  const currentPreviewSrc = current ? getPreviewSrc?.(current.id) : undefined;

  // Start muted inline preview on the settled active card when a preview clip exists.
  // Immediately pauses/unmounts while dragging or swiping so 60fps gesture feel stays intact.
  useEffect(() => {
    setPreviewActive(false);
    setPreviewReady(false);

    if (!currentPreviewSrc || isDragging || exitDir || shouldSkipMobilePreview()) {
      return;
    }

    const timer = window.setTimeout(() => {
      setPreviewActive(true);
    }, MOBILE_PREVIEW_SETTLE_MS);

    return () => window.clearTimeout(timer);
  }, [current?.id, currentPreviewSrc, isDragging, exitDir]);

  const commitSwipe = useCallback(
    (direction: "left" | "right") => {
      if (!current || exitDir) return;
      if (direction === "right" && !savedIds.has(current.id)) {
        onSave(current);
      }
      setExitDir(direction);
      setIsDragging(false);
      setDragX(0);

      exitTimerRef.current = window.setTimeout(() => {
        setHistory((prev) => [...prev.slice(-19), index]);
        setIndex((prev) => prev + 1);
        setExitDir(null);
      }, 220);
    },
    [current, exitDir, index, onSave, savedIds],
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0 || exitDir) return;
    const prevIndex = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setIndex(prevIndex);
    setDragX(0);
  }, [history, exitDir]);

  const handleShuffleRestart = useCallback(() => {
    const ids = episodes.map((ep) => ep.id);
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setDeckOrder(ids);
    setHistory([]);
    setIndex(0);
    setDragX(0);
    setExitDir(null);
  }, [episodes]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (exitDir || !current) return;
    // Ignore pointer starts on explicit action buttons.
    if ((event.target as HTMLElement).closest("button")) return;
    pointerStartRef.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    movedRef.current = false;
    setIsDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!movedRef.current && Math.abs(dx) < TAP_SLOP_PX && Math.abs(dy) < TAP_SLOP_PX) {
      return;
    }
    // If vertical gesture dominates early, release horizontal drag so page scrolling stays natural.
    if (!movedRef.current && Math.abs(dy) > Math.abs(dx) * 1.2) {
      pointerStartRef.current = null;
      setIsDragging(false);
      setDragX(0);
      return;
    }
    movedRef.current = true;
    setDragX(dx);
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    pointerStartRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!movedRef.current && current) {
      setIsDragging(false);
      setDragX(0);
      onWatch(current.id);
      return;
    }

    if (dragX >= SWIPE_THRESHOLD_PX) {
      commitSwipe("right");
    } else if (dragX <= -SWIPE_THRESHOLD_PX) {
      commitSwipe("left");
    } else {
      setIsDragging(false);
      setDragX(0);
    }
  };

  if (total === 0) return null;

  // End-of-deck celebration state
  if (!current) {
    return (
      <section
        aria-label="Featured archive monograph"
        className="md:hidden rounded-2xl border border-outline-variant/30 bg-surface-container p-6 text-center space-y-4"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
          <span className="material-symbols-outlined text-2xl">auto_awesome</span>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            Featured Monograph
          </p>
          <h2 className="font-headline text-lg font-extrabold text-on-surface">
            You&apos;ve explored all {total} monographs
          </h2>
          <p className="text-xs text-on-surface-variant">
            Shuffle the deck to rediscover research or dive into your saved Library.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2.5">
          {history.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-high px-4 py-2 text-xs font-bold text-on-surface"
            >
              <span className="material-symbols-outlined text-base">undo</span>
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={handleShuffleRestart}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-on-primary"
          >
            <span className="material-symbols-outlined text-base">shuffle</span>
            Shuffle &amp; Explore Again
          </button>
        </div>
      </section>
    );
  }

  const isCurrentSaved = savedIds.has(current.id);
  const isCurrentTrending = trendingIds?.has(current.id) ?? false;
  const dragRatio = Math.max(-1, Math.min(1, dragX / SWIPE_THRESHOLD_PX));
  const saveOpacity = exitDir === "right" ? 1 : Math.max(0, dragRatio);
  const nextOpacity = exitDir === "left" ? 1 : Math.max(0, -dragRatio);

  const cardTransform =
    exitDir === "right"
      ? "translateX(120%) rotate(14deg)"
      : exitDir === "left"
        ? "translateX(-120%) rotate(-14deg)"
        : `translateX(${dragX}px) rotate(${(dragX * 0.04).toFixed(2)}deg)`;

  return (
    <section aria-label="Featured archive monograph" className="md:hidden space-y-3">
      {/* 2-Card Physical Stack — viewport-height-aware so legacy 320×568 & 360×640 16:9 phones keep the Watch CTA clear of the bottom bar */}
      <div className="relative h-[min(372px,calc(100svh-292px))] min-h-[248px] w-full select-none">
        {/* Background peeking next card */}
        {next && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden bg-[#070b12] border border-white/10 shadow-md transition-transform duration-200"
            style={{
              transform: `scale(${(0.95 + Math.min(0.05, Math.abs(dragRatio) * 0.05)).toFixed(3)}) translateY(${(10 - Math.min(10, Math.abs(dragRatio) * 10)).toFixed(1)}px)`,
              opacity: 0.75 + Math.min(0.25, Math.abs(dragRatio) * 0.25),
            }}
          >
            <Image
              src={next.image}
              alt=""
              fill
              sizes="(max-width: 640px) 92vw, 480px"
              className="object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#070b12]/95 via-[#070b12]/35 to-[#070b12]/40" />
          </div>
        )}

        {/* Active swipeable top card */}
        <div
          role="group"
          aria-roledescription="swipeable monograph card"
          aria-label={`${current.title} — ${index + 1} of ${total}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{
            transform: cardTransform,
            opacity: exitDir ? 0 : 1,
            touchAction: "pan-y",
            transition: isDragging
              ? "none"
              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
          }}
          className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing rounded-2xl overflow-hidden bg-[#070b12] text-white shadow-xl border border-white/15 flex flex-col justify-between"
        >
          <Image
            src={current.image}
            alt={current.title}
            fill
            priority
            sizes="(max-width: 640px) 92vw, 480px"
            className="object-cover object-center pointer-events-none"
          />
          {previewActive && currentPreviewSrc ? (
            <video
              key={current.id}
              aria-hidden="true"
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              src={currentPreviewSrc}
              onPlaying={() => setPreviewReady(true)}
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                previewReady ? "opacity-100" : "opacity-0"
              }`}
            />
          ) : null}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070b12]/95 via-[#070b12]/30 to-[#070b12]/45" />

          {/* Directional Swipe Stamps */}
          {saveOpacity > 0.05 && (
            <div
              aria-hidden="true"
              style={{ opacity: saveOpacity }}
              className="pointer-events-none absolute top-14 left-5 z-20 -rotate-12 rounded-lg border-2 border-emerald-400 bg-emerald-500/20 px-3 py-1 text-sm font-black uppercase tracking-widest text-emerald-300 backdrop-blur-sm"
            >
              Save
            </div>
          )}
          {nextOpacity > 0.05 && (
            <div
              aria-hidden="true"
              style={{ opacity: nextOpacity }}
              className="pointer-events-none absolute top-14 right-5 z-20 rotate-12 rounded-lg border-2 border-white/75 bg-black/45 px-3 py-1 text-sm font-black uppercase tracking-widest text-white backdrop-blur-sm"
            >
              Next
            </div>
          )}

          {/* Top Bar: Single-line Brand Eyebrow + Deck Counter (no wrapping/truncation at 390px) */}
          <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-4">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#60a5fa] whitespace-nowrap">
              {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand mark */}
              <img
                alt=""
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 opacity-95"
                height={14}
                src="/brand/okkhor-mark-reverse.svg"
                width={14}
              />
              <span className="uppercase tracking-wider">Featured Monograph</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {previewReady && currentPreviewSrc ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white/90 backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" aria-hidden="true" />
                  Preview
                </span>
              ) : null}
              <span className="shrink-0 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums text-white/85 backdrop-blur-sm">
                {index + 1} / {total}
              </span>
            </div>
          </div>

          {/* Bottom Content: Discipline + Trending Pills, 2-line Title, 1-line Hook */}
          <div className="relative z-10 px-4 pb-4 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white/95 backdrop-blur-sm">
                {formatDisciplineLabel(current.discipline)}
              </span>
              {isCurrentTrending && (
                <span className="inline-flex items-center gap-0.5 rounded bg-[#0072d2] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                  <span aria-hidden="true" className="material-symbols-outlined text-xs">
                    local_fire_department
                  </span>
                  Trending
                </span>
              )}
            </div>
            <h2 className="font-headline text-[21px] font-extrabold leading-snug tracking-tight text-white line-clamp-2 drop-shadow-sm">
              {current.title}
            </h2>
            <p className="text-xs text-white/80 line-clamp-1">
              {current.summary}
            </p>
          </div>
        </div>
      </div>

      {/* Thumb-Zone Action Bar: Undo · Next (Left) · Watch · Save (Right) */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={handleUndo}
          disabled={history.length === 0 || Boolean(exitDir)}
          aria-label="Undo last swipe"
          className="inline-flex h-10 w-10 min-[320px]:h-11 min-[320px]:w-11 shrink-0 items-center justify-center rounded-full border border-outline-variant/35 bg-surface-container text-on-surface-variant hover:text-on-surface disabled:opacity-35 transition-colors"
        >
          <span className="material-symbols-outlined text-lg">undo</span>
        </button>

        <div className="flex flex-1 items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => commitSwipe("left")}
            disabled={Boolean(exitDir)}
            aria-label="Skip to next monograph"
            className="inline-flex h-10 w-10 min-[320px]:h-12 min-[320px]:w-12 shrink-0 items-center justify-center rounded-full border border-outline-variant/40 bg-surface-container text-on-surface hover:border-outline transition-colors"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>

          <button
            type="button"
            onClick={() => onWatch(current.id)}
            className="inline-flex min-h-11 min-[320px]:min-h-12 flex-1 max-w-[172px] items-center justify-center gap-1.5 rounded-full bg-primary !bg-[#0072d2] hover:!bg-[#0063e5] px-4 min-[320px]:px-5 text-sm font-bold text-white shadow-md transition-colors"
          >
            <span className="material-symbols-outlined text-lg material-symbols-filled">
              play_arrow
            </span>
            Watch
          </button>

          <button
            type="button"
            onClick={() => commitSwipe("right")}
            disabled={Boolean(exitDir)}
            aria-label={isCurrentSaved ? "Saved — next monograph" : "Save monograph to Library"}
            aria-pressed={isCurrentSaved}
            className={`inline-flex h-10 w-10 min-[320px]:h-12 min-[320px]:w-12 shrink-0 items-center justify-center rounded-full border transition-colors ${
              isCurrentSaved
                ? "border-primary bg-primary/15 text-primary"
                : "border-primary/40 bg-surface-container text-primary hover:bg-primary/10"
            }`}
          >
            <span
              className={`material-symbols-outlined text-xl ${
                isCurrentSaved ? "material-symbols-filled" : ""
              }`}
            >
              {isCurrentSaved ? "bookmark_added" : "bookmark_add"}
            </span>
          </button>
        </div>

        <span
          aria-hidden="true"
          className="hidden min-[380px]:inline-flex h-11 w-11 shrink-0 items-center justify-center text-[11px] font-medium text-on-surface-variant"
        >
          Swipe
        </span>
      </div>
    </section>
  );
}
