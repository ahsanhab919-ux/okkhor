"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { localizePath } from "@/src/modules/platform/domain/locale-path";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import {
  ArchiveShelfRow,
  ArchiveShowcaseCard,
  ThumbnailProgressOverlay,
  downloadEpisodeMonograph,
  formatTimestamp,
  getEpisodeWatchStats,
  getRelatedEpisodes,
  isEpisodeWatched,
  parseEpisodeDate,
  type ArchiveEpisode,
} from "./archive-rail";
import type { ArchiveCardItem, ArchiveItemFacet, DisciplineFacet } from "./catalog-types";
import { resolveResearchCover } from "./cover-art";
import { formatDisciplineLabel, normalizeDisciplineKey } from "./discipline-format";
import { resolvePlaybackSource } from "./playback-source";
import { Badge, HeroFrame, PosterCard } from "./primitives";
import { useViewerChrome } from "./viewer-chrome";
import { WatchPlayer } from "./watch-player";
import {
  clearWatchProgress,
  readHelpful,
  readOffline,
  readUpNext,
  readWatchProgress,
  writeHelpful,
  writeOffline,
  writeUpNext,
  writeWatchProgress,
} from "./watch-state";

export type { ArchiveCardItem, DisciplineFacet };

/** Hero playback lookup fallback, so the island renders without a server-provided map. */
const EMPTY_HERO_PLAYBACK: ReadonlyMap<
  string,
  { episodeId?: string; videoProvider?: string; videoReference?: string }
> = new Map();

/** Real per-item episode facets fallback, so the island renders without a server-provided map. */
const EMPTY_EPISODE_FACETS: ReadonlyMap<string, ArchiveItemFacet> = new Map();

const ARCHIVE_SCROLL_KEY = "okkhor-archive-scroll-y";

/** How many of the newest monographs the New Releases rail surfaces. */
const NEW_RELEASES_LIMIT = 12;

const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

/** The public-list orderings the archive accepts; mirrors the server's `sort` search param. */
type ArchiveSort = "newest" | "oldest" | "title";

function formatEpisodeDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "NOV 04, 2024";
  }
  const month = MONTHS[parsed.getUTCMonth()] ?? "NOV";
  const day = String(parsed.getUTCDate()).padStart(2, "0");
  return `${month} ${day}, ${parsed.getUTCFullYear()}`;
}

function extractTakeaways(text: string, limit = 3): string[] {
  return text
    .split(/[.!?]+\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 40)
    .slice(0, limit);
}

/**
 * The hover-preview source for one archive card. It resolves the same episode reference the hero
 * billboard already receives through the shared adapter, so no new playback data reaches the client
 * — the map is the one the archive already ships. Only a progressive file previews in a bare
 * `<video>`; an HLS ladder or a Cloudflare Stream asset needs the full player's engine, so those
 * cards return `undefined` and keep their still cover.
 */
function hoverPreviewSrc(
  playback: { episodeId?: string; videoProvider?: string; videoReference?: string } | undefined,
): string | undefined {
  if (!playback) {
    return undefined;
  }

  const source = resolvePlaybackSource(playback);

  return source.kind === "file" ? source.src : undefined;
}

/**
 * Adapts a real published monograph to the `okhor-new` `Episode` view model so the Watch screen can
 * render its episode-oriented UX (watch state, queue, offline cache) on top of this app's real
 * `ArchiveCardItem` catalog. Every catalogue attribute comes from the monograph's real published
 * episode: its discipline, its real runtime and its real access level. When no episode has been
 * published for an item the runtime is unknown and the discipline falls back to the item's own
 * first tag — never to an invented value.
 */
export function toArchiveEpisodes(
  items: ArchiveCardItem[],
  episodeFacetsByItemId: ReadonlyMap<string, ArchiveItemFacet>,
): ArchiveEpisode[] {
  return items.map((item) => {
    const facet = episodeFacetsByItemId.get(item.id);
    const discipline = facet?.discipline?.trim() || item.tags[0] || "General";
    const durationSeconds = facet?.durationSeconds;
    const summary = item.abstract.trim() || item.summaryBn.trim() || item.title;
    const takeaways = extractTakeaways(summary);

    if (takeaways.length === 0) {
      takeaways.push(`${item.title} — curated for the Okkhor illuminated research archive.`);
    }

    return {
      id: item.id,
      title: item.title,
      subtitle: item.tags.slice(0, 3).join(" · ") || undefined,
      discipline,
      duration: durationSeconds ? `${Math.max(1, Math.round(durationSeconds / 60))}m` : undefined,
      authors: item.authorName,
      scholarId: item.authorId ?? `scholar-${item.id}`,
      date: formatEpisodeDate(item.publishedAt),
      publishedAtIso: item.publishedAt,
      image: resolveResearchCover(item),
      isFree: facet?.accessLevel === "free",
      summary,
      keyTakeaways: takeaways,
      sections: [
        {
          id: "sec-1",
          heading: "1. Editorial Abstract",
          body: summary,
          banglaNote: item.summaryBn.trim() || undefined,
          citation: item.sourceUrl,
        },
      ],
      audioDurationSeconds: durationSeconds ?? 0,
    };
  });
}

/**
 * The catalogue hero copy, resolved to plain strings by the route (`ADR-002`). `title` also heads
 * the filtered views, where the active filter or query is appended verbatim.
 */
export type WatchCatalogueLabels = {
  eyebrow: string;
  title: string;
  lead: string;
};

/**
 * The Watch catalog: the Featured Monograph billboard leads the page, followed by the Continue
 * Watching / Free to Watch / New Releases rails, a discipline spotlight, one rail per real
 * discipline, a floating back-to-top control, and the Quick-Peek preview modal with row navigation
 * and "More like this".
 *
 * There is deliberately no index/discipline sidebar, sort control or facet bar above the catalogue:
 * discovery is the header's job (the ⌘K / '/' search overlay runs the real `GET /api/archive/search`
 * and lands on `/archive?q=…`), and the rails below carry the browse taxonomy, so the first thing a
 * visitor sees is the featured monograph rather than a wall of chrome.
 *
 * The catalog is the app's real published monographs (`listPublishedItems`) and the Library save
 * action hits the real `POST /api/library/items` endpoint. Every catalogue attribute — discipline,
 * runtime, access level — comes from the monograph's real published episode; a monograph with no
 * published episode shows an unknown runtime and degrades to a neutral discipline. Personal state
 * (resume position, Up Next queue, offline list) comes from this device through `watch-state`, so a
 * first-time visitor sees no fabricated progress and a returning visitor sees their own.
 *
 * A row with no items is never rendered.
 */
export function WatchScreen({
  items,
  labels,
  initialSavedIds,
  isAuthenticated,
  initialQuery = "",
  initialTag = "",
  initialDiscipline = "",
  initialSort = "newest",
  nextCursor,
  heroPlaybackByItemId = EMPTY_HERO_PLAYBACK,
  episodeFacetsByItemId = EMPTY_EPISODE_FACETS,
  promotedSpotlightDiscipline = null,
  trendingItemIds = [],
  locale = "en",
}: {
  items: ArchiveCardItem[];
  labels: WatchCatalogueLabels;
  initialSavedIds: string[];
  isAuthenticated: boolean;
  /** The active server-side search query (`?q`). */
  initialQuery?: string;
  /** The active server-side topic filter (`?tag`). */
  initialTag?: string;
  /** The active server-side discipline filter (`?discipline`). */
  initialDiscipline?: string;
  /** The active server-side ordering (`?sort`). */
  initialSort?: ArchiveSort;
  /** The keyset cursor for the next page of the filtered catalogue, when more exist. */
  nextCursor?: string;
  heroPlaybackByItemId?: ReadonlyMap<
    string,
    { episodeId?: string; videoProvider?: string; videoReference?: string }
  >;
  episodeFacetsByItemId?: ReadonlyMap<string, ArchiveItemFacet>;
  /** Admin-promoted discipline slug for the single Watch Spotlight (`null` = Auto). */
  promotedSpotlightDiscipline?: string | null;
  /** Research item ids automatically ranked by real watch_progress volume (most-watched first). */
  trendingItemIds?: string[];
  locale?: Locale;
}) {
  const router = useRouter();
  const { showToast } = useScholarOsChrome();
  // The shell's single `/api/viewer` read (`viewer-chrome.tsx`, `cacheable-public-surface.md` §7.3).
  // It is `null` for a guest and while the read is in flight, which is exactly the signal the library
  // seed below needs to avoid firing a doomed request.
  const { viewer } = useViewerChrome();
  const viewerId = viewer?.id ?? null;

  const episodes = useMemo(
    () => toArchiveEpisodes(items, episodeFacetsByItemId),
    [items, episodeFacetsByItemId],
  );

  // The catalogue-wide facets live in the URL and are resolved by the server; the island keeps only
  // device-local facets (saved, offline, queue, resume) as client state.
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [selectedDisciplineKey, setSelectedDisciplineKey] = useState<string>(() =>
    initialDiscipline ? normalizeDisciplineKey(initialDiscipline) : "",
  );
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [heroPaused, setHeroPaused] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [previewContext, setPreviewContext] = useState<{
    list: ArchiveEpisode[];
    index: number;
    label: string;
  } | null>(null);

  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set(initialSavedIds));
  const [signedIn, setSignedIn] = useState(isAuthenticated);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [offlineIds, setOfflineIds] = useState<string[]>([]);
  const [helpfulIds, setHelpfulIds] = useState<Set<string>>(() => new Set());
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>({});

  const recentSectionRef = useRef<HTMLElement>(null);
  const previewModalScrollRef = useRef<HTMLDivElement>(null);
  const previewDialogRef = useRef<HTMLDivElement>(null);
  const previewTriggerRef = useRef<HTMLElement | null>(null);
  const saveInFlightRef = useRef<Set<string>>(new Set());

  const previewEpisode = previewContext?.list[previewContext.index] ?? null;

  const previewRelated = useMemo(
    () => (previewEpisode ? getRelatedEpisodes(previewEpisode, episodes, 6) : []),
    [previewEpisode, episodes],
  );

  // Personal state is device-local and read after hydration, so the server render and the first
  // client render agree (`ADR-002`) and a first-time visitor starts genuinely empty.
  useEffect(() => {
    setQueueIds(readUpNext());
    setOfflineIds(readOffline());
    setHelpfulIds(new Set(readHelpful()));

    const stored = readWatchProgress();
    const progress: Record<string, number> = {};

    // Every recorded position is restored — not only the resumable ones — so a title the viewer
    // finished still reads as watched when they come back (`#13`).
    for (const [episodeId, entry] of Object.entries(stored)) {
      if (entry.positionSeconds > 0) {
        progress[episodeId] = entry.positionSeconds;
      }
    }

    setWatchProgress(progress);
  }, []);

  // The per-visitor save state is the island's own authorized, uncached read
  // (`GET /api/library/items`, `cacheable-public-surface.md` §7.3). The page body never reads the
  // viewer, so the artifact is byte-identical for everyone and only this island varies.
  //
  // It runs only once the shell's viewer read has produced a session: an anonymous visitor must not
  // fire the request at all, because a 401 logs a console error on the public Watch page. The shell
  // reaches the same conclusion from `/api/viewer` (which answers `viewer: null` for a guest, never a
  // 401), so gating here removes the noise without a second endpoint. A failed read still leaves the
  // initial (empty) state in place.
  useEffect(() => {
    if (!viewerId) {
      setSignedIn(false);
      return;
    }

    let cancelled = false;

    void fetch("/api/library/items", { credentials: "include" })
      .then(async (response) => {
        if (cancelled) {
          return;
        }

        if (response.status === 401) {
          setSignedIn(false);
          return;
        }

        if (!response.ok) {
          return;
        }

        const payload = (await response.json()) as { items?: string[] };
        if (cancelled) {
          return;
        }

        setSignedIn(true);
        setSavedIds(new Set(payload.items ?? []));
      })
      .catch(() => {
        // A failed read leaves the initial state in place; the save action still reports its own
        // outcome, so an anonymous visitor is unaffected.
      });

    // Hydrate account-backed Continue Watching progress from Postgres so signed-in members see
    // their resume rail across all browsers and devices (merged with local device progress).
    void fetch("/api/watch/progress", { credentials: "include" })
      .then(async (response) => {
        if (cancelled || !response.ok) return;
        const payload = (await response.json()) as {
          items?: Array<{
            itemId: string;
            positionSeconds: number;
            completedAt?: string;
          }>;
        };
        if (cancelled || !Array.isArray(payload.items)) return;

        setWatchProgress((prev) => {
          const merged = { ...prev };
          for (const row of payload.items ?? []) {
            if (!row.completedAt && row.positionSeconds > 0) {
              merged[row.itemId] = Math.max(merged[row.itemId] ?? 0, row.positionSeconds);
            }
          }
          return merged;
        });
      })
      .catch(() => {
        // Non-fatal: local device progress still works.
      });

    return () => {
      cancelled = true;
    };
  }, [viewerId]);

  const persistQueue = useCallback((ids: string[]) => {
    setQueueIds(ids);
    writeUpNext(ids);
  }, []);

  const persistOffline = useCallback((ids: string[]) => {
    setOfflineIds(ids);
    writeOffline(ids);
  }, []);

  // Restore scroll position when returning to the archive via Browser Back.
  useEffect(() => {
    try {
      const savedScroll = window.sessionStorage.getItem(ARCHIVE_SCROLL_KEY);
      if (!savedScroll) {
        return;
      }
      const y = Number(savedScroll);
      window.sessionStorage.removeItem(ARCHIVE_SCROLL_KEY);
      if (!Number.isNaN(y) && y > 0) {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
        });
      }
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  // Track scroll for the floating Back-to-Top button.
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 560);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (previewEpisode && previewModalScrollRef.current) {
      previewModalScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [previewEpisode]);

  // Move focus into the Quick-Peek dialog on open and cycle Tab inside it until it closes (`#15`).
  useEffect(() => {
    if (!previewEpisode) {
      return;
    }

    const dialog = previewDialogRef.current;
    if (!dialog) {
      return;
    }

    dialog.focus();

    function handleTab(event: KeyboardEvent) {
      if (event.key !== "Tab") {
        return;
      }

      const focusable = Array.from(
        dialog!.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => !element.hasAttribute("disabled"));

      if (focusable.length === 0) {
        return;
      }

      const firstElement = focusable[0];
      const lastElement = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === firstElement || active === dialog || !dialog!.contains(active))) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && active === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    dialog.addEventListener("keydown", handleTab);
    return () => dialog.removeEventListener("keydown", handleTab);
  }, [previewEpisode]);

  const heroBillboards = useMemo(() => episodes.slice(0, 3), [episodes]);

  // Auto-rotate the hero spotlight every 8s unless paused or previewing.
  useEffect(() => {
    if (heroPaused || previewEpisode || heroBillboards.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeroIndex((idx) => (idx + 1) % heroBillboards.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [heroPaused, previewEpisode, heroBillboards.length]);

  // Keyboard shortcuts: 'Escape' closes the preview, Left/Right step the modal. ('/' and ⌘K open
  // the header search overlay, which the consumer shell owns.)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (previewContext) {
        if (event.key === "Escape") {
          event.preventDefault();
          setPreviewContext(null);
          previewTriggerRef.current?.focus?.();
          return;
        }
        if (event.key === "ArrowLeft" && previewContext.list.length > 1) {
          event.preventDefault();
          setPreviewContext((prev) =>
            prev
              ? { ...prev, index: (prev.index - 1 + prev.list.length) % prev.list.length }
              : null,
          );
          return;
        }
        if (event.key === "ArrowRight" && previewContext.list.length > 1) {
          event.preventDefault();
          setPreviewContext((prev) =>
            prev ? { ...prev, index: (prev.index + 1) % prev.list.length } : null,
          );
          return;
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [previewContext]);

  const rememberArchiveScroll = () => {
    try {
      window.sessionStorage.setItem(ARCHIVE_SCROLL_KEY, String(window.scrollY));
    } catch {
      // Ignore storage errors.
    }
  };

  const openEpisode = (episodeId: string) => {
    rememberArchiveScroll();
    router.push(`/archive/${episodeId}`);
  };

  const openPreview = (episode: ArchiveEpisode, list: ArchiveEpisode[], label: string) => {
    const idx = Math.max(
      0,
      list.findIndex((entry) => entry.id === episode.id),
    );
    // Remember what had focus so closing the dialog can hand it back (`#15`).
    previewTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPreviewContext({ list, index: idx, label });
  };

  const closePreview = useCallback(() => {
    setPreviewContext(null);
    previewTriggerRef.current?.focus?.();
  }, []);

  const toggleQueueEpisode = (episodeId: string) => {
    persistQueue(
      queueIds.includes(episodeId)
        ? queueIds.filter((id) => id !== episodeId)
        : [...queueIds, episodeId],
    );
  };

  const toggleOfflineEpisode = (episode: ArchiveEpisode) => {
    const exists = offlineIds.includes(episode.id);
    showToast(
      exists
        ? `Removed ${episode.title} from your offline titles.`
        : `Saved ${episode.title} to watch offline.`,
      exists ? "info" : "success",
    );
    persistOffline(
      exists
        ? offlineIds.filter((id) => id !== episode.id)
        : [...offlineIds, episode.id],
    );
  };

  const toggleHelpfulEpisode = (episode: ArchiveEpisode) => {
    const exists = helpfulIds.has(episode.id);
    const next = new Set(helpfulIds);
    if (exists) {
      next.delete(episode.id);
    } else {
      next.add(episode.id);
    }
    setHelpfulIds(next);
    writeHelpful([...next]);
    showToast(
      exists ? `Removed helpful reaction from ${episode.title}.` : `Marked ${episode.title} as helpful.`,
      exists ? "info" : "success",
    );
  };

  const setWatchProgressFor = (episodeId: string, seconds: number) => {
    setWatchProgress((prev) =>
      seconds > 0 ? { ...prev, [episodeId]: seconds } : Object.fromEntries(
        Object.entries(prev).filter(([id]) => id !== episodeId),
      ),
    );

    if (seconds <= 0) {
      clearWatchProgress(episodeId);
    }
  };

  async function toggleSaveEpisode(episode: ArchiveEpisode) {
    if (!signedIn) {
      showToast("Sign in to save research items to your personal library.", "info");
      return;
    }

    // One in-flight save per title, so a double-click cannot fire overlapping POST/DELETE calls
    // that would leave the server and the button state disagreeing (`#11`).
    if (saveInFlightRef.current.has(episode.id)) {
      return;
    }

    const currentlySaved = savedIds.has(episode.id);
    saveInFlightRef.current.add(episode.id);

    setSavedIds((prev) => {
      const next = new Set(prev);
      if (currentlySaved) {
        next.delete(episode.id);
      } else {
        next.add(episode.id);
      }
      return next;
    });

    try {
      const response = currentlySaved
        ? await fetch(`/api/library/items/${encodeURIComponent(episode.id)}`, {
            method: "DELETE",
            credentials: "include",
          })
        : await fetch("/api/library/items", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ itemId: episode.id }),
          });

      if (!response.ok) {
        throw new Error("Save failed");
      }

      showToast(
        currentlySaved
          ? `Removed "${episode.title}" from your library.`
          : `Saved "${episode.title}" to your library.`,
        "success",
      );
    } catch {
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (currentlySaved) {
          next.add(episode.id);
        } else {
          next.delete(episode.id);
        }
        return next;
      });
      showToast("Could not update your library right now.", "warning");
    } finally {
      saveInFlightRef.current.delete(episode.id);
    }
  }

  // The catalogue-wide facets (search, topic, discipline, sort) are resolved by the server from the
  // URL; only the device-local facets below filter in the island.
  const hasQuery = initialQuery.trim().length > 0;
  const isServerFiltered =
    hasQuery || initialTag !== "" || initialDiscipline !== "" || initialSort !== "newest";
  const isFilteredView =
    isServerFiltered || selectedFilter !== "All" || selectedDisciplineKey !== "";

  const resumeWatchingEpisodes = useMemo(
    () =>
      episodes
        .filter((ep) => {
          const seconds = watchProgress[ep.id] ?? 0;
          return seconds > 0 && !isEpisodeWatched(ep, seconds);
        })
        .sort((a, b) => (watchProgress[b.id] ?? 0) - (watchProgress[a.id] ?? 0)),
    [episodes, watchProgress],
  );

  // New Releases is the newest published work — a real recency signal.
  const latestEpisodes = useMemo(
    () =>
      [...episodes]
        .sort((a, b) => parseEpisodeDate(b.publishedAtIso) - parseEpisodeDate(a.publishedAtIso))
        .slice(0, NEW_RELEASES_LIMIT),
    [episodes],
  );

  const latestIds = useMemo(() => new Set(latestEpisodes.map((ep) => ep.id)), [latestEpisodes]);

  const realTrendingSet = useMemo(() => new Set(trendingItemIds), [trendingItemIds]);

  // Automatic Trending Now: real most-watched items occupy #1, #2, ... first, with remaining slots
  // gracefully filled from newest published episodes during cold start.
  const trendingEpisodes = useMemo(() => {
    const byId = new Map(episodes.map((ep) => [ep.id, ep]));
    const ordered: ArchiveEpisode[] = [];
    const picked = new Set<string>();
    for (const id of trendingItemIds) {
      const ep = byId.get(id);
      if (ep && !picked.has(ep.id)) {
        picked.add(ep.id);
        ordered.push(ep);
      }
    }
    for (const ep of episodes) {
      if (ordered.length >= 10) break;
      if (!picked.has(ep.id)) {
        picked.add(ep.id);
        ordered.push(ep);
      }
    }
    return ordered.slice(0, 10);
  }, [episodes, trendingItemIds]);
  const trendingIds = useMemo(() => new Set(trendingEpisodes.map((ep) => ep.id)), [trendingEpisodes]);

  const sampleEpisodes = useMemo(() => episodes.filter((ep) => ep.isFree), [episodes]);

  const customQueueEpisodes = useMemo(
    () =>
      queueIds
        .map((id) => episodes.find((ep) => ep.id === id))
        .filter((ep): ep is ArchiveEpisode => Boolean(ep)),
    [queueIds, episodes],
  );

  // The island filters only over the server-returned page: the device-local shelves (saved, queue,
  // resume). The catalogue-wide search, topic, discipline and sort facets are already applied by the
  // server, so the page arrives pre-filtered and pre-ordered.
  const filteredEpisodes = useMemo(() => {
    const list = episodes.filter((ep) => {
      if (
        selectedDisciplineKey &&
        normalizeDisciplineKey(ep.discipline) !== selectedDisciplineKey
      ) {
        return false;
      }
      const watchedSec = watchProgress[ep.id] ?? 0;
      return (
        selectedFilter === "All" ||
        (selectedFilter === "Continue Watching" &&
          watchedSec > 0 &&
          !isEpisodeWatched(ep, watchedSec)) ||
        (selectedFilter === "Trending Now" && trendingIds.has(ep.id)) ||
        (selectedFilter === "Free to Watch" && ep.isFree) ||
        (selectedFilter === "New Releases" && latestIds.has(ep.id)) ||
        (selectedFilter === "Saved" && savedIds.has(ep.id)) ||
        (selectedFilter === "Up Next" && queueIds.includes(ep.id))
      );
    });

    // "Continue Watching" is a device-local recency ordering; every other mode keeps the server's.
    if (selectedFilter === "Continue Watching") {
      return [...list].sort((a, b) => (watchProgress[b.id] ?? 0) - (watchProgress[a.id] ?? 0));
    }

    return list;
  }, [episodes, selectedFilter, selectedDisciplineKey, savedIds, queueIds, watchProgress, latestIds, trendingIds]);

  const activeHero = heroBillboards[heroIndex % heroBillboards.length] ?? episodes[0];
  const heroWatchedSeconds = activeHero ? watchProgress[activeHero.id] ?? 0 : 0;
  const isHeroSaved = activeHero ? savedIds.has(activeHero.id) : false;

  // The catalog's real disciplines, normalized & deduplicated by slug (`climate` + `Climate` merge
  // into `Climate`) and ordered by monograph count.
  const disciplineSections = useMemo(() => {
    const groups = new Map<string, { label: string; episodes: ArchiveEpisode[] }>();
    for (const ep of episodes) {
      const key = normalizeDisciplineKey(ep.discipline);
      const existing = groups.get(key);
      if (existing) {
        existing.episodes.push(ep);
      } else {
        groups.set(key, {
          label: formatDisciplineLabel(ep.discipline),
          episodes: [ep],
        });
      }
    }
    return [...groups.entries()]
      .map(([key, group]) => ({
        key,
        discipline: group.label,
        title: group.label,
        subtitle: `Curated research monographs and studio briefings in ${group.label}`,
        episodes: group.episodes,
      }))
      .sort(
        (a, b) => b.episodes.length - a.episodes.length || a.discipline.localeCompare(b.discipline),
      );
  }, [episodes]);

  // One editorial Spotlight controlled by Admin Settings (`promotedSpotlightDiscipline`), falling
  // back to the most-populated discipline with a companion study. Excluded from the rails below
  // so no discipline is ever duplicated.
  const promotedKey = promotedSpotlightDiscipline
    ? normalizeDisciplineKey(promotedSpotlightDiscipline)
    : null;
  const disciplineSpotlight =
    (promotedKey
      ? disciplineSections.find((section) => section.key === promotedKey && section.episodes.length >= 2) ??
        disciplineSections.find((section) => section.key === promotedKey)
      : null) ??
    disciplineSections.find((section) => section.episodes.length >= 2) ??
    null;

  // Curated horizontal rails below the Spotlight: exclude the spotlighted discipline (zero
  // duplication) and require >= 3 titles so the Watch page stays dense like Netflix; all
  // disciplines remain 1-click accessible in the sticky left Disciplines sidebar.
  const curatedDisciplineRails = useMemo(
    () =>
      disciplineSections.filter(
        (section) =>
          section.key !== disciplineSpotlight?.key && section.episodes.length >= 3,
      ),
    [disciplineSections, disciplineSpotlight],
  );

  // A catalogue-wide facet change is a navigation back to the server; device-local facets reset here.
  const buildArchiveHref = (
    overrides: Partial<Record<"q" | "tag" | "discipline" | "sort", string | undefined>>,
  ) => {
    const params = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      q: initialQuery || undefined,
      tag: initialTag || undefined,
      discipline: initialDiscipline || undefined,
      sort: initialSort !== "newest" ? initialSort : undefined,
      ...overrides,
    };
    for (const [key, value] of Object.entries(merged)) {
      if (value) {
        params.set(key, value);
      }
    }
    const qs = params.toString();
    return qs ? `/archive?${qs}` : "/archive";
  };

  const loadMoreParams = new URLSearchParams();
  if (initialQuery) loadMoreParams.set("q", initialQuery);
  if (initialTag) loadMoreParams.set("tag", initialTag);
  if (initialDiscipline) loadMoreParams.set("discipline", initialDiscipline);
  if (initialSort !== "newest") loadMoreParams.set("sort", initialSort);
  if (nextCursor) loadMoreParams.set("cursor", nextCursor);
  const loadMoreHref = nextCursor ? `/archive?${loadMoreParams.toString()}` : undefined;

  const resetAllFilters = () => {
    setSelectedFilter("All");
    setSelectedDisciplineKey("");
    if (isServerFiltered) {
      router.push(localizePath(locale, "/archive"));
    }
  };

  // A device-local shelf switch (the sidebar's & rails' browse actions): it only re-orders the
  // island's own list, so it never leaves the page.
  const handleSelectSidebarFilter = (label: string) => {
    setSelectedDisciplineKey("");
    setSelectedFilter(label);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectDiscipline = (key: string) => {
    setSelectedFilter("All");
    setSelectedDisciplineKey((prev) => (prev === key ? "" : key));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleJumpToLatest = () => {
    setSelectedFilter("All");
    setSelectedDisciplineKey("");
    window.setTimeout(() => {
      recentSectionRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  const archiveNextHref = localizePath(locale, "/archive");

  const activeDisciplineLabel = selectedDisciplineKey
    ? disciplineSections.find((s) => s.key === selectedDisciplineKey)?.discipline ??
      formatDisciplineLabel(selectedDisciplineKey)
    : "";

  const pageTitle =
    activeDisciplineLabel ||
    initialTag ||
    (hasQuery
      ? `Search: ${initialQuery.trim()}`
      : selectedFilter !== "All"
        ? selectedFilter
        : labels.title);

  // The heading of the focused results grid, derived from the active discipline or shelf filter.
  const resultsHeading = activeDisciplineLabel
    ? `${activeDisciplineLabel} Monographs`
    : initialTag
      ? `Topic: ${initialTag}`
      : hasQuery
        ? `Results for "${initialQuery.trim()}"`
        : selectedFilter !== "All"
          ? selectedFilter
          : "Filtered Monographs";

  // The catalogue's own copy is kept off-screen: the Featured Monograph billboard is the page's
  // visual lead, so the eyebrow, headline and lead stay only as the document's single accessible
  // headline (the HeroFrame contract) rather than a visible band above it.
  const pageHeader = (
    <HeroFrame eyebrow={labels.eyebrow} title={pageTitle} lead={labels.lead} className="sr-only" />
  );

  if (episodes.length === 0) {
    // A filtered search that found nothing is a different story from an empty catalogue.
    if (isServerFiltered || selectedFilter !== "All") {
      return (
        <>
          {pageHeader}
          <section className="p-12 rounded-2xl bg-surface-container border border-outline-variant/25 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-outline">search_off</span>
            <h2 className="font-headline font-bold text-base text-on-surface mt-3">
              No matching monographs found
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              Try a different search or topic, or clear the active filters.
            </p>
            <Link
              href="/archive"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
            >
              Show Full Archive
            </Link>
          </section>
        </>
      );
    }

    return (
      <>
        {pageHeader}
        <section className="p-12 rounded-2xl bg-surface-container border border-outline-variant/25 text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-outline">movie</span>
          <h2 className="font-headline font-bold text-base text-on-surface mt-3">
            Nothing published yet
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            The editorial team is preparing the first release. Check back soon.
          </p>
        </section>
      </>
    );
  }

  const sidebarBrowseItems: Array<{ label: string; icon: string; count?: number }> = [
    { label: "All", icon: "home", count: episodes.length },
    ...(resumeWatchingEpisodes.length > 0
      ? [{ label: "Continue Watching", icon: "play_circle", count: resumeWatchingEpisodes.length }]
      : []),
    { label: "Trending Now", icon: "trending_up", count: trendingEpisodes.length },
    { label: "New Releases", icon: "local_fire_department", count: latestEpisodes.length },
    ...(sampleEpisodes.length > 0
      ? [{ label: "Free to Watch", icon: "lock_open", count: sampleEpisodes.length }]
      : []),
    ...(savedIds.size > 0
      ? [{ label: "Saved", icon: "bookmark", count: savedIds.size }]
      : []),
  ];

  const renderSidebarContent = () => (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-outline px-2 mb-1">
          Archive Index
        </p>
        <div className="flex flex-col gap-0.5">
          {sidebarBrowseItems.map((item) => {
            const active = selectedDisciplineKey === "" && selectedFilter === item.label;
            return (
              <button
                key={item.label}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectSidebarFilter(item.label)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? "bg-primary/12 text-primary font-bold"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <span className="material-symbols-outlined text-sm">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === "number" ? (
                  <span className="text-[10px] font-mono tabular-nums text-outline">{item.count}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {disciplineSections.length > 0 && (
        <div className="space-y-1.5 pt-3 border-t border-outline-variant/20">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-outline px-1">
            Disciplines
          </p>
          <div className="flex flex-wrap gap-1.5">
            {disciplineSections.map((section) => {
              const active = selectedDisciplineKey === section.key;
              return (
                <button
                  key={section.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectDiscipline(section.key)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-tertiary/15 text-tertiary font-bold ring-1 ring-tertiary/30"
                      : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                  }`}
                >
                  <span className="truncate max-w-[9.5rem]">{section.discipline}</span>
                  <span className="text-[10px] font-mono tabular-nums text-outline shrink-0">
                    {section.episodes.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* Sticky Left Disciplines & Browse Sidebar (Desktop) */}
        <aside
          aria-label="Disciplines and browse filters"
          className="hidden lg:block w-56 shrink-0 lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto custom-scrollbar rounded-2xl bg-surface-container-low border border-outline-variant/20 p-3.5"
        >
          {renderSidebarContent()}
        </aside>

        {/* Mobile Netflix-Style Horizontal Category & Discipline Chip Strip */}
        <div className="w-full lg:hidden space-y-2">
          <div
            role="navigation"
            aria-label="Browse categories and disciplines"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          >
            {sidebarBrowseItems.map((item) => {
              const active = selectedDisciplineKey === "" && selectedFilter === item.label;
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectSidebarFilter(item.label)}
                  className={`inline-flex shrink-0 min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline-variant/30 bg-surface-container text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === "number" ? (
                    <span className={`text-[10px] font-mono tabular-nums ${active ? "text-on-primary/80" : "text-outline"}`}>
                      {item.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
            {disciplineSections.map((section) => {
              const active = selectedDisciplineKey === section.key;
              return (
                <button
                  key={section.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectDiscipline(section.key)}
                  className={`inline-flex shrink-0 min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "border-tertiary bg-tertiary/15 text-tertiary"
                      : "border-outline-variant/30 bg-surface-container text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span>{section.discipline}</span>
                  <span className="text-[10px] font-mono tabular-nums text-outline">
                    {section.episodes.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0 flex-1 w-full space-y-8">
          {pageHeader}

          {/* Custom Cross-Discipline Up Next Queue Strip */}
          {customQueueEpisodes.length > 0 && (
            <section
              aria-label="Up Next custom study queue"
              className="rounded-xl bg-surface-container border border-tertiary/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="material-symbols-outlined text-xl text-tertiary shrink-0">
                  playlist_play
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-on-surface">
                    Up Next Study Queue ·{" "}
                    <span className="font-mono tabular-nums text-tertiary">
                      {customQueueEpisodes.length}
                    </span>{" "}
                    {customQueueEpisodes.length === 1 ? "monograph" : "monographs"}
                  </div>
                  <p className="text-[11px] text-on-surface-variant truncate max-w-xl">
                    {customQueueEpisodes.map((ep) => ep.title).join(" · ")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEpisode(customQueueEpisodes[0].id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold hover:opacity-95 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-sm material-symbols-filled">
                    play_arrow
                  </span>
                  Play Queue
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSidebarFilter("Up Next")}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-container-high text-xs font-semibold text-on-surface hover:text-primary whitespace-nowrap"
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => persistQueue([])}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-error whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </section>
          )}

          {/* Filtered / Search Results View (Clean Focused Catalog Grid) */}
          {isFilteredView ? (
            <section className="space-y-5 pb-10">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/20">
                <div>
                  <h2 className="font-headline font-extrabold text-2xl text-on-surface">
                    {resultsHeading}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                    Showing {filteredEpisodes.length}{" "}
                    {filteredEpisodes.length === 1 ? "monograph" : "monographs"}
                    {isServerFiltered ? " matching the active filters" : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-high text-xs font-bold text-primary hover:bg-surface-container-highest transition-colors whitespace-nowrap shrink-0"
                >
                  Reset View
                </button>
              </div>

              {filteredEpisodes.length === 0 ? (
                <div className="p-12 rounded-2xl bg-surface-container border border-outline-variant/25 text-center space-y-3">
                  <span className="material-symbols-outlined text-4xl text-outline">
                    search_off
                  </span>
                  <p className="text-base font-headline font-bold text-on-surface">
                    No matching monographs found
                  </p>
                  <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                    Try adjusting your search or filters, or reset the view.
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
                  >
                    Show Full Archive
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                    {filteredEpisodes.map((ep) => {
                      const watchedSec = watchProgress[ep.id] ?? 0;
                      const isResume = selectedFilter === "Continue Watching";
                      return (
                        <ArchiveShowcaseCard
                          key={ep.id}
                          episode={ep}
                          previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(ep.id))}
                          progressSeconds={watchedSec}
                          isSaved={savedIds.has(ep.id)}
                          isOfflineCached={offlineIds.includes(ep.id)}
                          searchQuery={initialQuery}
                          showSummary={hasQuery}
                          isResumeCard={isResume}
                          onPlayClick={() => openEpisode(ep.id)}
                          onPreviewClick={() =>
                            openPreview(
                              ep,
                              filteredEpisodes,
                              selectedFilter !== "All" ? selectedFilter : "Filtered Results",
                            )
                          }
                          onToggleSave={() => void toggleSaveEpisode(ep)}
                      onToggleHelpful={() => toggleHelpfulEpisode(ep)}
                      isHelpful={helpfulIds.has(ep.id)}
                          onDetailClick={isResume ? () => openEpisode(ep.id) : undefined}
                          onClearProgress={
                            isResume
                              ? () => {
                                  setWatchProgressFor(ep.id, 0);
                                  showToast(`Removed ${ep.title} from Continue Watching.`, "info");
                                }
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>

                  {loadMoreHref && (
                    <div className="flex justify-center pt-2">
                      <Link
                        href={loadMoreHref}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface hover:border-primary/60 hover:text-primary transition-colors whitespace-nowrap"
                      >
                        Load more monographs
                        <span className="material-symbols-outlined text-base">expand_more</span>
                      </Link>
                    </div>
                  )}
                </>
              )}
            </section>
          ) : (
            <>
              {/* Netflix-Style Full-Bleed Cinematic Hero Billboard (earlier compact min-h-[340px] sizing) */}
              {activeHero && (
                <section
                  aria-label="Featured archive monograph"
                  onMouseEnter={() => setHeroPaused(true)}
                  onMouseLeave={() => setHeroPaused(false)}
                  onFocus={() => setHeroPaused(true)}
                  onBlur={() => setHeroPaused(false)}
                  className="relative rounded-2xl overflow-hidden bg-[#070b12] text-white shadow-xl border border-white/10 min-h-[340px] flex flex-col justify-end"
                >
                  {/* Full-bleed background artwork or muted autoplay preview */}
                  <div className="absolute inset-0 bg-[#070b12]">
                    {activeHero.isFree ? (
                      <WatchPlayer
                        key={activeHero.id}
                        id={activeHero.id}
                        title={activeHero.title}
                        posterSrc={activeHero.image}
                        source={resolvePlaybackSource({
                          episodeId: heroPlaybackByItemId.get(activeHero.id)?.episodeId,
                          videoProvider: heroPlaybackByItemId.get(activeHero.id)?.videoProvider,
                          videoReference: heroPlaybackByItemId.get(activeHero.id)?.videoReference,
                        })}
                        captions={[]}
                        autoplayMuted
                        compact
                        showMuteControl
                      />
                    ) : (
                      // A members-only episode is delivered only through the gated broker, which
                      // refuses a preview with no admitted stream (`§4.5-2`, D5). The catalogue
                      // hero shows the cover instead of firing a doomed gated request; the detail
                      // page still enforces the real access decision and admits the stream.
                      <Image
                        src={activeHero.image}
                        alt={activeHero.title}
                        fill
                        priority
                        sizes="100vw"
                        className="object-cover object-center"
                      />
                    )}
                    {/* Cinematic multi-stop dark scrim for razor-sharp legibility in both Light & Dark modes */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b12]/95 via-[#070b12]/70 to-[#070b12]/20" />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070b12]/95 via-[#070b12]/25 to-[#070b12]/50" />
                    <ThumbnailProgressOverlay
                      episode={activeHero}
                      watchedSeconds={heroWatchedSeconds}
                      statusPosition="bottom-right"
                    />
                  </div>

                  {/* Hero Foreground Content */}
                  <div className="relative z-10 p-6 sm:p-8 flex flex-col justify-end gap-4 max-w-2xl">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#60a5fa]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand monogram */}
                        <img
                          alt=""
                          aria-hidden="true"
                          className="h-4 w-4 opacity-95"
                          height={16}
                          src="/brand/okkhor-mark-reverse.svg"
                          width={16}
                        />
                        <span className="uppercase tracking-widest">Featured Monograph</span>
                        {realTrendingSet.has(activeHero.id) ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#0072d2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            <span aria-hidden="true" className="material-symbols-outlined text-xs">
                              local_fire_department
                            </span>
                            Trending
                          </span>
                        ) : null}
                        <span aria-hidden="true" className="text-white/40">
                          ·
                        </span>
                        <span className="text-white/85 font-semibold">
                          {activeHero.discipline}
                        </span>
                        <span aria-hidden="true" className="text-white/40">
                          ·
                        </span>
                        <span className="text-white/85 font-semibold tabular-nums">
                          {activeHero.duration ?? activeHero.date}
                        </span>
                      </div>

                      <h2 className="text-[22px] sm:text-3xl lg:text-4xl font-extrabold font-headline tracking-tight leading-snug sm:leading-tight text-white text-balance drop-shadow-sm">
                        {activeHero.title}
                      </h2>
                      <p className="text-sm sm:text-base text-white/80 max-w-xl leading-relaxed line-clamp-2">
                        {activeHero.summary}
                      </p>

                      {/* The hero's trust row. Only three claims are made, and each is backed by a
                          real field: the author comes from the monograph's resolved author, the
                          access chip from the published episode's access level, and the source
                          link from the item's own recorded original URL. */}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-white/80">
                        {activeHero.authors.trim() ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">person</span>
                            {activeHero.authors}
                          </span>
                        ) : null}
                        <span className="rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                          {activeHero.isFree ? "Free to watch" : "Members only"}
                        </span>
                        {activeHero.sections[0]?.citation ? (
                          <a
                            href={activeHero.sections[0].citation}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/50 hover:bg-white/20"
                          >
                            <span className="material-symbols-outlined text-sm">open_in_new</span>
                            Original paper
                          </a>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => openEpisode(activeHero.id)}
                          className="col-span-2 sm:col-span-1 inline-flex min-h-11 items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-primary !bg-[#0072d2] hover:!bg-[#0063e5] text-white text-xs sm:text-sm font-bold shadow-lg shadow-black/30 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span className="material-symbols-outlined text-lg material-symbols-filled">
                            play_arrow
                          </span>
                          {heroWatchedSeconds > 0
                            ? `Resume at ${formatTimestamp(heroWatchedSeconds)}`
                            : "Watch"}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEpisode(activeHero.id)}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-xl bg-white/15 border border-white/25 text-white text-xs sm:text-sm font-bold backdrop-blur-md hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span className="material-symbols-outlined text-base">menu_book</span>
                          Read Paper
                        </button>

                        <button
                          type="button"
                          onClick={() => void toggleSaveEpisode(activeHero)}
                          aria-pressed={isHeroSaved}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs sm:text-sm font-bold backdrop-blur-md hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span
                            className={`material-symbols-outlined text-base ${
                              isHeroSaved ? "text-[#60a5fa] material-symbols-filled" : ""
                            }`}
                          >
                            {isHeroSaved ? "bookmark_added" : "bookmark_add"}
                          </span>
                          {isHeroSaved ? "Saved" : "Save"}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/15">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setHeroIndex(
                                (idx) =>
                                  (idx - 1 + heroBillboards.length) % heroBillboards.length,
                              )
                            }
                            aria-label="Previous spotlight monograph"
                            className="hidden sm:flex w-7 h-7 rounded-lg bg-white/10 border border-white/20 items-center justify-center text-white hover:bg-white/20 transition-colors"
                          >
                            <span className="material-symbols-outlined text-base">
                              chevron_left
                            </span>
                          </button>

                          {heroBillboards.map((item, idx) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setHeroIndex(idx)}
                              aria-label={`Spotlight ${item.title}`}
                              className="group h-6 min-w-6 flex items-center justify-center"
                            >
                              <span
                                className={`h-1.5 rounded-full transition-all ${
                                  idx === heroIndex % heroBillboards.length
                                    ? "w-7 bg-[#0072d2]"
                                    : "w-2 bg-white/35 group-hover:bg-white/65"
                                }`}
                              />
                            </button>
                          ))}

                          <button
                            type="button"
                            onClick={() =>
                              setHeroIndex((idx) => (idx + 1) % heroBillboards.length)
                            }
                            aria-label="Next spotlight monograph"
                            className="hidden sm:flex w-7 h-7 rounded-lg bg-white/10 border border-white/20 items-center justify-center text-white hover:bg-white/20 transition-colors"
                          >
                            <span className="material-symbols-outlined text-base">
                              chevron_right
                            </span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleJumpToLatest}
                          className="text-xs font-semibold text-[#60a5fa] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          Jump to Latest
                          <span className="material-symbols-outlined text-sm">south</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

                  {/* Continue Watching Rail (Netflix leads with personal resume first) */}
                  {resumeWatchingEpisodes.length > 0 && (
                    <ArchiveShelfRow
                      title="Continue Watching"
                      subtitle="Pick up right where you left off"
                      episodes={resumeWatchingEpisodes}
                      headerRight={
                        <button
                          type="button"
                          onClick={() => router.push(localizePath(locale, "/library"))}
                          className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                        >
                          My Library
                          <span className="material-symbols-outlined text-base">chevron_right</span>
                        </button>
                      }
                      renderCard={(ep) => {
                        const watchedSec = watchProgress[ep.id] ?? 0;
                        return (
                          <ArchiveShowcaseCard
                            episode={ep}
                            previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(ep.id))}
                            progressSeconds={watchedSec}
                            isSaved={savedIds.has(ep.id)}
                            isOfflineCached={offlineIds.includes(ep.id)}
                            isResumeCard
                            onPlayClick={() => openEpisode(ep.id)}
                            onPreviewClick={() =>
                              openPreview(ep, resumeWatchingEpisodes, "Continue Watching")
                            }
                            onToggleSave={() => void toggleSaveEpisode(ep)}
                            onToggleHelpful={() => toggleHelpfulEpisode(ep)}
                            isHelpful={helpfulIds.has(ep.id)}
                            onDetailClick={() => openEpisode(ep.id)}
                            onClearProgress={() => {
                              setWatchProgressFor(ep.id, 0);
                              showToast(`Removed ${ep.title} from Continue Watching.`, "info");
                            }}
                          />
                        );
                      }}
                    />
                  )}

                  {savedIds.size > 0 && (
                    <ArchiveShelfRow
                      title="My List"
                      subtitle="Saved to your library"
                      episodes={episodes.filter((ep) => savedIds.has(ep.id))}
                      renderCard={(ep) => (
                        <ArchiveShowcaseCard
                          key={ep.id}
                          episode={ep}
                          previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(ep.id))}
                          isSaved
                          isOfflineCached={offlineIds.includes(ep.id)}
                          onPlayClick={() => openEpisode(ep.id)}
                          onPreviewClick={() => openPreview(ep, episodes, "My List")}
                          onToggleSave={() => void toggleSaveEpisode(ep)}
                          onToggleHelpful={() => toggleHelpfulEpisode(ep)}
                          isHelpful={helpfulIds.has(ep.id)}
                        />
                      )}
                    />
                  )}

                  {/* Trending Now (Top 10) Rail — exact same PosterCard + giant outlined 1–10 numeral style as Landing */}
                  {trendingEpisodes.length > 0 && (
                    <ArchiveShelfRow
                      title="Trending Now"
                      subtitle="Most-watched monographs across the Okkhor archive"
                      episodes={trendingEpisodes}
                      headerRight={
                        <button
                          type="button"
                          onClick={() => handleSelectSidebarFilter("Trending Now")}
                          className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                        >
                          Browse All
                          <span className="material-symbols-outlined text-base">chevron_right</span>
                        </button>
                      }
                      renderCard={(ep, idx) => (
                        <PosterCard
                          key={ep.id}
                          onSelect={() => openPreview(ep, trendingEpisodes, "Trending Now")}
                          title={ep.title}
                          imageSrc={ep.image}
                          rank={idx + 1}
                          meta={ep.authors}
                          action={
                            realTrendingSet.has(ep.id) ? (
                              <Badge tone="primary">Trending</Badge>
                            ) : (
                              <Badge tone={ep.isFree ? "accent" : "primary"}>
                                {ep.isFree ? "Free" : "Members"}
                              </Badge>
                            )
                          }
                        />
                      )}
                    />
                  )}

                  {/* New Releases Rail */}
                  <ArchiveShelfRow
                    sectionRef={recentSectionRef}
                    title="New Releases"
                    subtitle="Freshly published research breakdowns and recorded studio briefings"
                    episodes={latestEpisodes}
                    headerRight={
                      <button
                        type="button"
                        onClick={() => handleSelectSidebarFilter("New Releases")}
                        className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        Browse All
                        <span className="material-symbols-outlined text-base">chevron_right</span>
                      </button>
                    }
                    renderCard={(ep) => (
                      <ArchiveShowcaseCard
                        episode={ep}
                        previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(ep.id))}
                        badgeText="New"
                        isTrending={realTrendingSet.has(ep.id)}
                        progressSeconds={watchProgress[ep.id]}
                        isSaved={savedIds.has(ep.id)}
                        isOfflineCached={offlineIds.includes(ep.id)}
                        onPlayClick={() => openEpisode(ep.id)}
                        onPreviewClick={() => openPreview(ep, latestEpisodes, "New Releases")}
                        onToggleSave={() => void toggleSaveEpisode(ep)}
                        onToggleHelpful={() => toggleHelpfulEpisode(ep)}
                        isHelpful={helpfulIds.has(ep.id)}
                      />
                    )}
                  />

                  {/* Free to Watch Rail — positioned below New Releases so sparse open-access sets never leave the first viewport empty */}
                  <ArchiveShelfRow
                    title="Free to Watch"
                    subtitle="Open-access monographs verified by Okkhor Fellows"
                    episodes={sampleEpisodes}
                    headerRight={
                      <button
                        type="button"
                        onClick={() => handleSelectSidebarFilter("Free to Watch")}
                        className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        Browse All
                        <span className="material-symbols-outlined text-base">chevron_right</span>
                      </button>
                    }
                    renderCard={(ep) => (
                      <ArchiveShowcaseCard
                        episode={ep}
                        previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(ep.id))}
                        progressSeconds={watchProgress[ep.id]}
                        isSaved={savedIds.has(ep.id)}
                        isOfflineCached={offlineIds.includes(ep.id)}
                        onPlayClick={() => openEpisode(ep.id)}
                        onPreviewClick={() => openPreview(ep, sampleEpisodes, "Free to Watch")}
                        onToggleSave={() => void toggleSaveEpisode(ep)}
                        onToggleHelpful={() => toggleHelpfulEpisode(ep)}
                        isHelpful={helpfulIds.has(ep.id)}
                      />
                    )}
                  />

              {/* Discipline Spotlight — the most-populated real discipline, with its companion study */}
              {disciplineSpotlight && (() => {
                const spotlightLead = disciplineSpotlight.episodes[0];
                const spotlightCompanion = disciplineSpotlight.episodes[1];
                return (
                  <section className="space-y-4">
                    <div>
                      <h2 className="text-xl font-extrabold font-headline">
                        {disciplineSpotlight.discipline} Spotlight
                      </h2>
                      <p className="text-xs text-on-surface-variant">
                        Editorial monograph highlight and companion peer study
                      </p>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                      <div className="lg:col-span-8 rounded-2xl bg-surface-container border border-outline-variant/30 overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
                        <div className="md:col-span-5 aspect-[16/10] md:aspect-auto relative min-h-[200px]">
                          <Image
                            src={spotlightLead.image}
                            alt={spotlightLead.title}
                            fill
                            sizes="(max-width: 768px) 100vw, 40vw"
                            className="object-cover"
                          />
                          <ThumbnailProgressOverlay
                            episode={spotlightLead}
                            watchedSeconds={watchProgress[spotlightLead.id]}
                            statusPosition="bottom-left"
                          />
                        </div>
                        <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
                          <div className="space-y-2.5">
                            <div className="flex items-center gap-2 text-[11px] font-bold text-tertiary">
                              <span className="uppercase tracking-widest">Featured Monograph</span>
                        {realTrendingSet.has(activeHero.id) ? (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#0072d2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            <span aria-hidden="true" className="material-symbols-outlined text-xs">
                              local_fire_department
                            </span>
                            Trending
                          </span>
                        ) : null}
                              <span aria-hidden="true" className="text-outline">
                                ·
                              </span>
                              <span className="text-on-surface-variant tabular-nums">
                                {spotlightLead.duration ?? spotlightLead.date}
                              </span>
                            </div>
                            <h3 className="font-headline font-bold text-lg text-on-surface text-balance">
                              {spotlightLead.title}
                            </h3>
                            <p className="text-xs text-on-surface-variant leading-relaxed">
                              {spotlightLead.summary}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={() => openEpisode(spotlightLead.id)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold hover:opacity-95 whitespace-nowrap"
                            >
                              <span className="material-symbols-outlined text-base material-symbols-filled">
                                play_arrow
                              </span>
                              {getEpisodeWatchStats(spotlightLead, watchProgress[spotlightLead.id])
                                .isInProgress
                                ? `Resume at ${formatTimestamp(watchProgress[spotlightLead.id])}`
                                : "Watch"}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEpisode(spotlightLead.id)}
                              className="px-4 py-2 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold hover:bg-surface-container-highest whitespace-nowrap"
                            >
                              Read Paper
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                downloadEpisodeMonograph(spotlightLead);
                                showToast(
                                  `Downloaded the printable monograph for ${spotlightLead.title}.`,
                                  "success",
                                );
                              }}
                              className="px-4 py-2 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:bg-surface-container-high whitespace-nowrap"
                            >
                              Download Monograph
                            </button>
                          </div>
                        </div>
                      </div>

                      {spotlightCompanion ? (
                        <div className="lg:col-span-4 flex">
                          <div className="w-full">
                            <ArchiveShowcaseCard
                              episode={spotlightCompanion}
                              previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(spotlightCompanion.id))}
                              badgeText="Companion Study"
                              badgeAccent="tertiary"
                              progressSeconds={watchProgress[spotlightCompanion.id]}
                              isSaved={savedIds.has(spotlightCompanion.id)}
                              isOfflineCached={offlineIds.includes(spotlightCompanion.id)}
                              onPlayClick={() => openEpisode(spotlightCompanion.id)}
                              onPreviewClick={() =>
                                openPreview(
                                  spotlightCompanion,
                                  [spotlightLead, spotlightCompanion],
                                  `${disciplineSpotlight.discipline} Spotlight`,
                                )
                              }
                              onToggleSave={() => void toggleSaveEpisode(spotlightCompanion)}
                              onToggleHelpful={() => toggleHelpfulEpisode(spotlightCompanion)}
                              isHelpful={helpfulIds.has(spotlightCompanion.id)}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </section>
                );
              })()}

              {/* Guest Conversion Funnel — blurred-poster teaser at midpoint; foreground drives height so CTAs never clip */}
              {!signedIn && episodes.length > 0 && (
                <section
                  aria-label="Unlock the full Okkhor research archive"
                  className="relative overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container-low"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-4 opacity-35 blur-[2px] select-none"
                  >
                    {episodes.slice(0, 6).map((ep) => (
                      <div
                        key={`teaser-${ep.id}`}
                        className="relative h-full min-h-[120px] overflow-hidden rounded-xl bg-surface-container"
                      >
                        <Image
                          src={ep.image}
                          alt=""
                          fill
                          sizes="(max-width: 640px) 50vw, 16vw"
                          className="object-cover"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="relative z-10 bg-gradient-to-t from-surface/95 via-surface/85 to-surface/70 flex flex-col items-center justify-center text-center px-6 py-9 sm:py-10">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
                      Full Archive Access
                    </p>
                    <h2 className="mt-1 font-headline text-xl sm:text-2xl font-extrabold text-on-surface text-balance">
                      Unlock the full Okkhor research archive
                    </h2>
                    <p className="mt-2 max-w-xl text-xs sm:text-sm text-on-surface-variant">
                      Sign in or create an account to watch members-only studio briefings, save to
                      My Library, and sync progress across devices.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      <Link
                        href={`/auth?mode=signup&next=${encodeURIComponent(archiveNextHref)}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary !bg-[#0072d2] hover:!bg-[#0063e5] px-5 py-2.5 text-xs font-bold text-white whitespace-nowrap transition-colors"
                      >
                        Get Started
                      </Link>
                      <Link
                        href={`/auth?next=${encodeURIComponent(archiveNextHref)}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-surface-container-high border border-outline-variant/40 px-5 py-2.5 text-xs font-bold text-on-surface hover:border-primary/60 whitespace-nowrap transition-colors"
                      >
                        Sign in
                      </Link>
                    </div>
                  </div>
                </section>
              )}

              {/* Curated Discipline Arrow-Slide Rails (excludes promoted Spotlight; >= 3 titles each) */}
              {curatedDisciplineRails.length > 0 && (
                <div className="space-y-9 pb-10">
                  {curatedDisciplineRails.map((section) => (
                    <ArchiveShelfRow
                      key={section.key}
                      title={section.title}
                    subtitle={section.subtitle}
                    episodes={section.episodes}
                    headerRight={
                      /* A single row-header affordance, the way a Netflix row works: the rail shows
                         the titles and the cards start playback, so the header only offers the way
                         out of the row — into every monograph of this discipline. */
                      <Link
                        href={buildArchiveHref({ discipline: section.discipline })}
                        className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                      >
                        Explore all
                        <span className="material-symbols-outlined text-base">chevron_right</span>
                      </Link>
                    }
                    renderCard={(ep) => (
                      <ArchiveShowcaseCard
                        episode={ep}
                        previewSrc={hoverPreviewSrc(heroPlaybackByItemId.get(ep.id))}
                        isTrending={realTrendingSet.has(ep.id)}
                        progressSeconds={watchProgress[ep.id]}
                        isSaved={savedIds.has(ep.id)}
                        isOfflineCached={offlineIds.includes(ep.id)}
                        onPlayClick={() => openEpisode(ep.id)}
                        onPreviewClick={() => openPreview(ep, section.episodes, section.discipline)}
                        onToggleSave={() => void toggleSaveEpisode(ep)}
                      onToggleHelpful={() => toggleHelpfulEpisode(ep)}
                      isHelpful={helpfulIds.has(ep.id)}
                      />
                    )}
                  />
                ))}
                </div>
              )}

              {loadMoreHref && (
                <div className="flex justify-center pb-8">
                  <Link
                    href={loadMoreHref}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface hover:border-primary/60 hover:text-primary transition-colors whitespace-nowrap"
                  >
                    Load more monographs
                    <span className="material-symbols-outlined text-base">expand_more</span>
                  </Link>
                </div>
              )}
            </>
          )}
      </div>
      </div>

      {/* Floating Back-to-Top Button */}
      {showBackToTop && !previewEpisode && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Back to top"
          className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-surface-container-high/95 backdrop-blur-md border border-outline-variant/40 text-xs font-bold text-on-surface shadow-xl hover:border-primary/60 hover:text-primary transition-all"
        >
          <span className="material-symbols-outlined text-base">arrow_upward</span>
          <span>Top</span>
        </button>
      )}

      {/* Quick-Peek Preview Modal with Row Prev/Next Arrows */}
      {previewContext && previewEpisode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Quick preview of ${previewEpisode.title}`}
          ref={previewDialogRef}
          tabIndex={-1}
          onClick={closePreview}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-okkhor-fade-in focus:outline-none"
        >
          <div
            ref={previewModalScrollRef}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto custom-scrollbar rounded-2xl bg-surface-container border border-outline-variant/35 shadow-2xl my-auto"
          >
            <div className="aspect-[16/9] relative bg-black">
              <Image
                src={previewEpisode.image}
                alt={previewEpisode.title}
                fill
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-black/35 to-black/25" />

              {previewContext.list.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewContext((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index - 1 + prev.list.length) % prev.list.length,
                            }
                          : null,
                      )
                    }
                    aria-label="Previous preview monograph"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 text-white hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors"
                  >
                    <span className="material-symbols-outlined text-xl">chevron_left</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewContext((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % prev.list.length } : null,
                      )
                    }
                    aria-label="Next preview monograph"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 text-white hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors"
                  >
                    <span className="material-symbols-outlined text-xl">chevron_right</span>
                  </button>
                </>
              )}

              <div className="absolute top-3 left-4 flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-black/70 text-white/90 text-[11px] font-semibold backdrop-blur-sm tabular-nums">
                  {previewContext.label} · {previewContext.index + 1} of {previewContext.list.length}
                </span>
              </div>

              <button
                type="button"
                onClick={closePreview}
                aria-label="Close preview"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/75 text-white hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>

              <div className="absolute bottom-4 left-6 right-6 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white/90">
                  <span className="px-2 py-0.5 rounded bg-primary text-on-primary text-[10px] uppercase tracking-wider">
                    {previewEpisode.discipline}
                  </span>
                  {previewEpisode.isFree && (
                    <span className="px-2 py-0.5 rounded bg-white/15 text-white text-[10px] font-semibold">
                      Free to watch
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {previewEpisode.duration ?? previewEpisode.date}
                    {(() => {
                      const stats = getEpisodeWatchStats(
                        previewEpisode,
                        watchProgress[previewEpisode.id],
                      );
                      if (stats.isCompleted) return " · Watched";
                      if (stats.isInProgress) return ` · ${stats.percent}% watched`;
                      return "";
                    })()}
                  </span>
                </div>
                <h2 className="font-headline font-extrabold text-xl sm:text-2xl text-white leading-snug text-balance">
                  {previewEpisode.title}
                </h2>
              </div>

              <ThumbnailProgressOverlay
                episode={previewEpisode}
                watchedSeconds={watchProgress[previewEpisode.id]}
                showStatusTag={false}
                barHeightClass="h-1.5"
              />
            </div>

            <div className="p-6 space-y-5">
              {previewEpisode.subtitle && (
                <p className="text-xs font-semibold text-primary">{previewEpisode.subtitle}</p>
              )}

              <p className="text-sm text-on-surface-variant leading-relaxed">
                {previewEpisode.summary}
              </p>

              <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
                <span>Authored by</span>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewContext(null);
                    router.push("/scholars");
                  }}
                  className="font-bold text-on-surface hover:text-primary hover:underline"
                >
                  {previewEpisode.authors}
                </button>
                <span aria-hidden="true">·</span>
                <span>{previewEpisode.date}</span>
              </div>

              {previewEpisode.keyTakeaways.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-outline-variant/20">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-outline">
                    Key Takeaways
                  </p>
                  <ul className="space-y-1.5 text-xs text-on-surface-variant">
                    {previewEpisode.keyTakeaways.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-primary font-bold mt-0.5">•</span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const episodeId = previewEpisode.id;
                    closePreview();
                    openEpisode(episodeId);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-95 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base material-symbols-filled">
                    play_arrow
                  </span>
                  {(watchProgress[previewEpisode.id] ?? 0) > 0 &&
                  !isEpisodeWatched(previewEpisode, watchProgress[previewEpisode.id])
                    ? `Resume (${formatTimestamp(watchProgress[previewEpisode.id])})`
                    : "Watch"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const episodeId = previewEpisode.id;
                    closePreview();
                    openEpisode(episodeId);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/30 text-xs font-bold hover:bg-surface-container-highest whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base">menu_book</span>
                  Read Paper
                </button>

                <button
                  type="button"
                  onClick={() => void toggleSaveEpisode(previewEpisode)}
                  aria-pressed={savedIds.has(previewEpisode.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:border-primary/50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base text-primary">
                    {savedIds.has(previewEpisode.id) ? "bookmark_added" : "bookmark_add"}
                  </span>
                  {savedIds.has(previewEpisode.id) ? "Saved" : "Save"}
                </button>

                <button
                  type="button"
                  onClick={() => toggleQueueEpisode(previewEpisode.id)}
                  aria-pressed={queueIds.includes(previewEpisode.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:border-primary/50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base text-tertiary">
                    {queueIds.includes(previewEpisode.id) ? "playlist_add_check" : "playlist_add"}
                  </span>
                  {queueIds.includes(previewEpisode.id) ? "Queued" : "Queue"}
                </button>

                <button
                  type="button"
                  onClick={() => toggleHelpfulEpisode(previewEpisode)}
                  aria-pressed={helpfulIds.has(previewEpisode.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:border-primary/50 whitespace-nowrap"
                >
                  <span
                    className={`material-symbols-outlined text-base ${
                      helpfulIds.has(previewEpisode.id) ? "text-primary material-symbols-filled" : ""
                    }`}
                  >
                    thumb_up
                  </span>
                  {helpfulIds.has(previewEpisode.id) ? "Marked helpful" : "Helpful"}
                </button>

                <button
                  type="button"
                  onClick={() => toggleOfflineEpisode(previewEpisode)}
                  aria-pressed={offlineIds.includes(previewEpisode.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:border-primary/50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base text-emerald-500">
                    {offlineIds.includes(previewEpisode.id) ? "offline_pin" : "download_for_offline"}
                  </span>
                  {offlineIds.includes(previewEpisode.id) ? "Available offline" : "Save offline"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const currentlyWatched = isEpisodeWatched(
                      previewEpisode,
                      watchProgress[previewEpisode.id],
                    );

                    if (!currentlyWatched && previewEpisode.audioDurationSeconds <= 0) {
                      showToast(
                        `The runtime for ${previewEpisode.title} is not published yet, so it cannot be marked as watched.`,
                        "info",
                      );
                      return;
                    }

                    setWatchProgressFor(
                      previewEpisode.id,
                      currentlyWatched ? 0 : previewEpisode.audioDurationSeconds,
                    );

                    showToast(
                      currentlyWatched
                        ? `Marked ${previewEpisode.title} as unwatched.`
                        : `Marked ${previewEpisode.title} as watched.`,
                      "info",
                    );
                  }}
                  aria-pressed={isEpisodeWatched(
                    previewEpisode,
                    watchProgress[previewEpisode.id],
                  )}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:border-primary/50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base text-emerald-500">
                    {isEpisodeWatched(previewEpisode, watchProgress[previewEpisode.id])
                      ? "check_circle"
                      : "radio_button_unchecked"}
                  </span>
                  {isEpisodeWatched(previewEpisode, watchProgress[previewEpisode.id])
                    ? "Watched"
                    : "Mark Watched"}
                </button>
              </div>

              {previewRelated.length > 0 && (
                <div className="pt-5 border-t border-outline-variant/25 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-headline font-extrabold text-base text-on-surface">
                        More Like This
                      </h3>
                      <p className="text-[11px] text-on-surface-variant">
                        Related monographs in {previewEpisode.discipline}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const targetDiscipline = previewEpisode.discipline;
                        closePreview();
                        handleSelectSidebarFilter(targetDiscipline);
                      }}
                      className="text-xs font-bold text-primary hover:underline whitespace-nowrap"
                    >
                      Explore {previewEpisode.discipline}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {previewRelated.map(({ episode: rel, matchReason }) => {
                      const relQueued = queueIds.includes(rel.id);
                      const relatedList = [
                        rel,
                        ...previewRelated
                          .map((entry) => entry.episode)
                          .filter((entry) => entry.id !== rel.id),
                      ];
                      return (
                        <div
                          key={rel.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openPreview(rel, relatedList, "More Like This")}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openPreview(rel, relatedList, "More Like This");
                            }
                          }}
                          className="group/rel cursor-pointer rounded-xl bg-surface-container-low border border-outline-variant/25 overflow-hidden hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all flex flex-col"
                        >
                          <div className="aspect-[16/10] relative overflow-hidden bg-black">
                            <Image
                              src={rel.image}
                              alt={rel.title}
                              fill
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                              className="object-cover group-hover/rel:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />
                            <div className="absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1 max-w-[calc(100%-3rem)]">
                              <span className="px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold uppercase tracking-wider">
                                {rel.discipline}
                              </span>
                              {rel.isFree && (
                                <span className="px-1.5 py-0.5 rounded bg-white/20 text-white text-[9px] font-bold uppercase tracking-wider">
                                  Free
                                </span>
                              )}
                            </div>
                            <div className="absolute top-2 right-2 flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={
                                  relQueued
                                    ? `Remove ${rel.title} from Up Next`
                                    : `Add ${rel.title} to Up Next`
                                }
                                title={relQueued ? "In Queue" : "Add to Queue"}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  toggleQueueEpisode(rel.id);
                                }}
                                className={`w-6 h-6 rounded-full flex items-center justify-center backdrop-blur-sm transition-colors ${
                                  relQueued
                                    ? "bg-tertiary text-on-tertiary"
                                    : "bg-black/70 text-white hover:bg-primary hover:text-on-primary"
                                }`}
                              >
                                <span className="material-symbols-outlined text-xs">
                                  {relQueued ? "playlist_add_check" : "playlist_add"}
                                </span>
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Watch ${rel.title}`}
                              title="Watch"
                              onClick={(event) => {
                                event.stopPropagation();
                                closePreview();
                                openEpisode(rel.id);
                              }}
                              className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/80 text-white border border-white/25 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover/rel:opacity-100 hover:bg-primary hover:text-on-primary transition-all"
                            >
                              <span className="material-symbols-outlined text-base material-symbols-filled">
                                play_arrow
                              </span>
                            </button>

                            <ThumbnailProgressOverlay
                              episode={rel}
                              watchedSeconds={watchProgress[rel.id]}
                              statusPosition="bottom-left"
                              barHeightClass="h-1"
                            />
                          </div>

                          <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                            <div className="space-y-1">
                              <div className="text-[10px] font-semibold text-primary truncate">
                                {matchReason}
                              </div>
                              <h4 className="font-headline font-bold text-xs text-on-surface line-clamp-2 group-hover/rel:text-primary transition-colors leading-snug">
                                {rel.title}
                              </h4>
                              <p className="text-[11px] text-on-surface-variant line-clamp-2 leading-relaxed">
                                {rel.summary}
                              </p>
                            </div>
                            <div className="pt-1.5 border-t border-outline-variant/20 flex items-center justify-between text-[10px] text-on-surface-variant tabular-nums">
                              <span>{rel.duration ?? rel.date}</span>
                              <span>{rel.date}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
