"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
import { resolvePlaybackSource } from "./playback-source";
import { HeroFrame } from "./primitives";
import { useViewerChrome } from "./viewer-chrome";
import { WatchPlayer } from "./watch-player";
import {
  clearWatchProgress,
  readOffline,
  readUpNext,
  readWatchProgress,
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

const SORT_LABELS: Record<ArchiveSort, string> = {
  newest: "Newest",
  oldest: "Oldest",
  title: "Title A–Z",
};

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
 * The Watch catalog: sticky archive index sidebar with a mobile drawer, scoped search,
 * length/offline/unwatched facets, removable active chips, an auto-rotating featured billboard with
 * a muted preview, Continue Watching / Free to Watch / New Releases rails, a discipline spotlight,
 * one rail per real discipline, a tag index, a floating back-to-top control, and the Quick-Peek
 * preview modal with row navigation and "More like this".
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
  tagFacets = [],
  disciplineFacets = [],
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
  /** The real published tag facets from the page, shown as the sidebar's topic index. */
  tagFacets?: DisciplineFacet[];
  /** The real published discipline facets, shown as the sidebar's discipline index. */
  disciplineFacets?: DisciplineFacet[];
  heroPlaybackByItemId?: ReadonlyMap<
    string,
    { episodeId?: string; videoProvider?: string; videoReference?: string }
  >;
  episodeFacetsByItemId?: ReadonlyMap<string, ArchiveItemFacet>;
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
  // device-local facets (saved, offline, queue, unwatched, resume) as client state.
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [unwatchedOnly, setUnwatchedOnly] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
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
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>({});

  const recentSectionRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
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

  // Keyboard shortcuts: '/' focuses search, 'Escape' closes preview, Left/Right step the modal.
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

      const target = document.activeElement;
      const isField =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT";

      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isField) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === "Escape" && target === searchInputRef.current) {
        if (searchInputRef.current?.value) {
          searchInputRef.current.value = "";
        } else {
          searchInputRef.current?.blur();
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
        ? `Removed ${episode.title} from your reading list.`
        : `Added ${episode.title} to your reading list.`,
      exists ? "info" : "success",
    );
    persistOffline(
      exists
        ? offlineIds.filter((id) => id !== episode.id)
        : [...offlineIds, episode.id],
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
  const isFilteredView = isServerFiltered || selectedFilter !== "All" || offlineOnly || unwatchedOnly;

  const activeFilterCount =
    (selectedFilter !== "All" ? 1 : 0) + (offlineOnly ? 1 : 0) + (unwatchedOnly ? 1 : 0);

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

  const sampleEpisodes = useMemo(() => episodes.filter((ep) => ep.isFree), [episodes]);

  const customQueueEpisodes = useMemo(
    () =>
      queueIds
        .map((id) => episodes.find((ep) => ep.id === id))
        .filter((ep): ep is ArchiveEpisode => Boolean(ep)),
    [queueIds, episodes],
  );

  const unwatchedCount = useMemo(
    () => episodes.filter((ep) => !isEpisodeWatched(ep, watchProgress[ep.id])).length,
    [episodes, watchProgress],
  );

  // The island filters only over the server-returned page: the device-local shelves (saved, queue,
  // resume) and the device-local facets (offline, unwatched). The catalogue-wide search, topic,
  // discipline and sort facets are already applied by the server, so the page arrives pre-filtered
  // and pre-ordered.
  const filteredEpisodes = useMemo(() => {
    const offlineSet = new Set(offlineIds);
    const list = episodes.filter((ep) => {
      const watchedSec = watchProgress[ep.id] ?? 0;
      const matchesFilter =
        selectedFilter === "All" ||
        (selectedFilter === "Continue Watching" &&
          watchedSec > 0 &&
          !isEpisodeWatched(ep, watchedSec)) ||
        (selectedFilter === "Free to Watch" && ep.isFree) ||
        (selectedFilter === "New Releases" && latestIds.has(ep.id)) ||
        (selectedFilter === "Saved" && savedIds.has(ep.id)) ||
        (selectedFilter === "Up Next" && queueIds.includes(ep.id));

      if (!matchesFilter) {
        return false;
      }

      if (offlineOnly && !offlineSet.has(ep.id)) {
        return false;
      }

      if (unwatchedOnly && isEpisodeWatched(ep, watchedSec)) {
        return false;
      }

      return true;
    });

    // "Continue Watching" is a device-local recency ordering; every other mode keeps the server's.
    if (selectedFilter === "Continue Watching") {
      return [...list].sort((a, b) => (watchProgress[b.id] ?? 0) - (watchProgress[a.id] ?? 0));
    }

    return list;
  }, [
    episodes,
    selectedFilter,
    savedIds,
    queueIds,
    watchProgress,
    offlineOnly,
    unwatchedOnly,
    offlineIds,
    latestIds,
  ]);

  const activeHero = heroBillboards[heroIndex % heroBillboards.length] ?? episodes[0];
  const heroWatchedSeconds = activeHero ? watchProgress[activeHero.id] ?? 0 : 0;
  const isHeroSaved = activeHero ? savedIds.has(activeHero.id) : false;

  // The catalog's real disciplines, grouped from the episodes themselves and ordered by how many
  // monographs each holds — never from a hardcoded taxonomy.
  const disciplineSections = useMemo(() => {
    const groups = new Map<string, ArchiveEpisode[]>();
    for (const ep of episodes) {
      const bucket = groups.get(ep.discipline);
      if (bucket) {
        bucket.push(ep);
      } else {
        groups.set(ep.discipline, [ep]);
      }
    }
    return [...groups.entries()]
      .map(([discipline, groupEpisodes]) => ({
        discipline,
        title: discipline,
        subtitle: `Curated research monographs and studio briefings in ${discipline}`,
        episodes: groupEpisodes,
      }))
      .sort(
        (a, b) => b.episodes.length - a.episodes.length || a.discipline.localeCompare(b.discipline),
      );
  }, [episodes]);

  // The most-populated real discipline, spotlighted only when it holds a companion study.
  const disciplineSpotlight =
    disciplineSections.find((section) => section.episodes.length >= 2) ?? null;

  const offlineCachedCount = offlineIds.length;

  const primaryIndexTabs: { label: string; icon: string; count?: number }[] = [
    { label: "All", icon: "library_books" },
    ...(resumeWatchingEpisodes.length > 0
      ? [
          {
            label: "Continue Watching",
            icon: "play_circle",
            count: resumeWatchingEpisodes.length,
          },
        ]
      : []),
    ...(customQueueEpisodes.length > 0
      ? [{ label: "Up Next", icon: "playlist_play", count: customQueueEpisodes.length }]
      : []),
    { label: "Free to Watch", icon: "auto_awesome", count: sampleEpisodes.length },
    { label: "New Releases", icon: "schedule", count: latestEpisodes.length },
    { label: "Saved", icon: "bookmark", count: savedIds.size },
  ];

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
    setOfflineOnly(false);
    setUnwatchedOnly(false);
    router.push("/archive");
  };

  const handleSelectSidebarFilter = (label: string) => {
    setSelectedFilter(label);
    setMobileFiltersOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleJumpToLatest = () => {
    setSelectedFilter("All");
    setOfflineOnly(false);
    setUnwatchedOnly(false);
    window.setTimeout(() => {
      recentSectionRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  // The catalogue-wide facets currently in the URL, each removable via a server round-trip.
  const serverChips: { key: string; label: string; href: string }[] = [];
  if (hasQuery) {
    serverChips.push({
      key: "query",
      label: `Search: "${initialQuery.trim()}"`,
      href: buildArchiveHref({ q: undefined }),
    });
  }
  if (initialDiscipline) {
    serverChips.push({
      key: "discipline",
      label: `Discipline: ${initialDiscipline}`,
      href: buildArchiveHref({ discipline: undefined }),
    });
  }
  if (initialTag) {
    serverChips.push({
      key: "tag",
      label: `Topic: ${initialTag}`,
      href: buildArchiveHref({ tag: undefined }),
    });
  }
  if (initialSort !== "newest") {
    serverChips.push({
      key: "sort",
      label: `Sort: ${SORT_LABELS[initialSort]}`,
      href: buildArchiveHref({ sort: undefined }),
    });
  }

  const activeChips: { key: string; label: string; onClear: () => void }[] = [];
  if (selectedFilter !== "All") {
    activeChips.push({
      key: "filter",
      label: `Index: ${selectedFilter}`,
      onClear: () => setSelectedFilter("All"),
    });
  }
  if (offlineOnly) {
    activeChips.push({ key: "offline", label: "Reading List", onClear: () => setOfflineOnly(false) });
  }
  if (unwatchedOnly) {
    activeChips.push({ key: "unwatched", label: "Unwatched Only", onClear: () => setUnwatchedOnly(false) });
  }

  // The sidebar discipline index: the catalogue-wide facet when the page provides one, else the
  // disciplines present on this page.
  const sidebarDisciplines: DisciplineFacet[] =
    disciplineFacets.length > 0
      ? disciplineFacets
      : disciplineSections.map((section) => ({
          name: section.discipline,
          count: section.episodes.length,
        }));

  const renderSidebarContent = () => (
    <>
      <div className="space-y-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-outline px-2 mb-2">
          Archive Index
        </p>
        {primaryIndexTabs.map((item) => {
          const isActive = selectedFilter === item.label;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => handleSelectSidebarFilter(item.label)}
              aria-pressed={isActive}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                isActive
                  ? "bg-primary/15 text-primary border border-primary/25"
                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span className="material-symbols-outlined text-base shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === "number" && item.count > 0 && (
                <span className="text-[10px] font-mono tabular-nums text-outline shrink-0">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-outline px-2">
          Disciplines
        </p>
        <div className="flex flex-wrap lg:flex-col gap-1">
          {sidebarDisciplines.map((facet) => {
            const isActive = initialDiscipline === facet.name;
            return (
              <Link
                key={facet.name}
                href={buildArchiveHref({ discipline: facet.name })}
                onClick={() => setMobileFiltersOpen(false)}
                aria-current={isActive ? "true" : undefined}
                className={`flex items-center justify-between gap-2 text-left px-3 py-1.5 rounded-lg text-xs transition-colors ${
                  isActive
                    ? "bg-tertiary/15 text-tertiary font-bold"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <span className="truncate">{facet.name}</span>
                <span className="text-[10px] font-mono tabular-nums text-outline shrink-0">
                  {facet.count}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {tagFacets.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-outline px-2">
            Topics
          </p>
          <div className="flex flex-wrap gap-1">
            {tagFacets.map((tag) => (
              <Link
                key={tag.name}
                href={buildArchiveHref({ tag: tag.name })}
                onClick={() => setMobileFiltersOpen(false)}
                aria-current={initialTag === tag.name ? "true" : undefined}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors ${
                  initialTag === tag.name
                    ? "bg-primary/15 text-primary font-bold"
                    : "bg-surface-container text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span className="truncate max-w-[9rem]">{tag.name}</span>
                <span className="font-mono tabular-nums text-outline">{tag.count}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const pageTitle =
    initialDiscipline ||
    initialTag ||
    (hasQuery
      ? `Search: ${initialQuery.trim()}`
      : selectedFilter !== "All"
        ? selectedFilter
        : labels.title);

  // The heading of the focused results grid, derived from the server-side facets in the URL.
  const resultsHeading = initialDiscipline
    ? `${initialDiscipline} Monographs`
    : initialTag
      ? `Topic: ${initialTag}`
      : hasQuery
        ? `Results for "${initialQuery.trim()}"`
        : selectedFilter !== "All"
          ? selectedFilter
          : "Filtered Monographs";

  const pageHeader = <HeroFrame eyebrow={labels.eyebrow} title={pageTitle} lead={labels.lead} />;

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

  return (
    <>
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
        {/* Desktop Sticky Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto custom-scrollbar space-y-6 rounded-2xl bg-surface-container-low border border-outline-variant/20 p-5">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Collapsible Filter Bar */}
        <div className="lg:hidden rounded-2xl border border-outline-variant/20 bg-surface-container-low/60 px-4 py-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-container border border-outline-variant/30 text-xs font-bold text-on-surface"
            >
              <span className="material-symbols-outlined text-base text-primary">tune</span>
              <span>Index &amp; Disciplines</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary text-[10px] font-mono tabular-nums">
                  {activeFilterCount}
                </span>
              )}
              <span className="material-symbols-outlined text-base">
                {mobileFiltersOpen ? "expand_less" : "expand_more"}
              </span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              {selectedFilter !== "All" && (
                <span className="text-xs font-semibold text-primary truncate">
                  {selectedFilter}
                </span>
              )}
              {isFilteredView && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-bold text-tertiary hover:underline shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {mobileFiltersOpen && (
            <div className="pt-2 space-y-5 animate-okkhor-fade-in">{renderSidebarContent()}</div>
          )}
        </div>

        <main className="flex-1 min-w-0 space-y-8">
          {pageHeader}

          {/* Top Archive Search Bar — a GET form so search and sort round-trip to the server */}
          <section aria-label="Archive article search and filters" className="space-y-3">
            <form
              method="get"
              action="/archive"
              className="flex flex-col xl:flex-row xl:items-center gap-3"
            >
              <div className="relative flex-1 flex items-center">
                <span className="material-symbols-outlined text-xl text-primary absolute left-4 pointer-events-none">
                  search
                </span>
                <input
                  ref={searchInputRef}
                  id="archive-search-input"
                  name="q"
                  type="search"
                  defaultValue={initialQuery}
                  aria-label="Search papers by title, abstract, or summary"
                  placeholder="Search papers by title, abstract, or summary... (Press / to focus)"
                  className="w-full pl-12 pr-24 py-3 rounded-xl bg-surface-container border border-outline-variant/35 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary transition-colors"
                />
                <div className="absolute right-3 flex items-center gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-on-surface-variant">
                    {episodes.length} {episodes.length === 1 ? "title" : "titles"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label htmlFor="archive-sort-select" className="text-xs text-on-surface-variant">
                  Sort:
                </label>
                <select
                  id="archive-sort-select"
                  name="sort"
                  defaultValue={initialSort}
                  onChange={(event) => event.currentTarget.form?.requestSubmit()}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-container border border-outline-variant/30 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="newest">{SORT_LABELS.newest}</option>
                  <option value="oldest">{SORT_LABELS.oldest}</option>
                  <option value="title">{SORT_LABELS.title}</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-95 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base">search</span>
                  <span>Search</span>
                </button>
              </div>

              {initialTag && <input type="hidden" name="tag" value={initialTag} />}
              {initialDiscipline && (
                <input type="hidden" name="discipline" value={initialDiscipline} />
              )}
            </form>

            {/* Pre-search browse taxonomy — the references lead their browse surface with Popular /
                Trending / Explore. Here it is the real published disciplines and topics as one-tap
                shortcuts, shown only before a query or facet narrows the grid; it also gives mobile a
                visible index that the sidebar otherwise keeps behind its drawer. */}
            {!isServerFiltered && (disciplineFacets.length > 0 || tagFacets.length > 0) ? (
              <div className="flex flex-wrap items-center gap-2" aria-label="Popular topics">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  <span className="material-symbols-outlined text-sm text-primary">
                    local_fire_department
                  </span>
                  Popular
                </span>
                {disciplineFacets.slice(0, 4).map((facet) => (
                  <Link
                    key={`discipline-${facet.name}`}
                    href={buildArchiveHref({ discipline: facet.name })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant/30 bg-surface-container px-3 py-1 text-[11px] font-semibold text-on-surface hover:border-primary hover:text-primary transition-colors"
                  >
                    {facet.name}
                    <span className="tabular-nums text-on-surface-variant">{facet.count}</span>
                  </Link>
                ))}
                {tagFacets.slice(0, 6).map((facet) => (
                  <Link
                    key={`tag-${facet.name}`}
                    href={buildArchiveHref({ tag: facet.name })}
                    className="inline-flex items-center rounded-full border border-outline-variant/25 px-3 py-1 text-[11px] font-medium text-on-surface-variant hover:border-primary hover:text-primary transition-colors"
                  >
                    #{facet.name}
                  </Link>
                ))}
              </div>
            ) : null}

            {/* Device-local facet bar: Offline & Unwatched */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOfflineOnly((v) => !v)}
                  aria-pressed={offlineOnly}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                    offlineOnly
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-surface-container text-on-surface-variant border-outline-variant/25 hover:text-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-sm">offline_pin</span>
                  <span>Reading List</span>
                  {offlineCachedCount > 0 && (
                    <span className="font-mono tabular-nums opacity-85">({offlineCachedCount})</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setUnwatchedOnly((v) => !v)}
                  aria-pressed={unwatchedOnly}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                    unwatchedOnly
                      ? "bg-primary text-on-primary border-primary"
                      : "bg-surface-container text-on-surface-variant border-outline-variant/25 hover:text-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-sm">visibility_off</span>
                  <span>Unwatched</span>
                  <span className="font-mono tabular-nums opacity-80">({unwatchedCount})</span>
                </button>
              </div>

              {isFilteredView && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-bold text-primary hover:underline whitespace-nowrap"
                >
                  Reset all filters
                </button>
              )}
            </div>

            {/* Removable active chips: catalogue-wide facets (server) and device-local facets */}
            {(serverChips.length > 0 || activeChips.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {serverChips.map((chip) => (
                  <Link
                    key={chip.key}
                    href={chip.href}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary/12 text-primary border border-primary/25 text-[11px] font-semibold hover:bg-primary/20 transition-colors"
                  >
                    <span>{chip.label}</span>
                    <span className="material-symbols-outlined text-xs">close</span>
                  </Link>
                ))}
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onClear}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary/12 text-primary border border-primary/25 text-[11px] font-semibold hover:bg-primary/20 transition-colors"
                  >
                    <span>{chip.label}</span>
                    <span className="material-symbols-outlined text-xs">close</span>
                  </button>
                ))}
              </div>
            )}
          </section>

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
                    {offlineOnly && offlineCachedCount === 0
                      ? "You have not added any monographs to your reading list yet. Click the download icon on any card to save it to this device."
                      : "Try adjusting your search or filters, or reset the view."}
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
                          progressSeconds={watchedSec}
                          isSaved={savedIds.has(ep.id)}
                          isQueued={queueIds.includes(ep.id)}
                          isOfflineCached={offlineIds.includes(ep.id)}
                          searchQuery={initialQuery}
                          showSummary={hasQuery}
                          isResumeCard={isResume}
                          onCardClick={rememberArchiveScroll}
                          onPlayClick={() => openEpisode(ep.id)}
                          onPreviewClick={() =>
                            openPreview(
                              ep,
                              filteredEpisodes,
                              selectedFilter !== "All" ? selectedFilter : "Filtered Results",
                            )
                          }
                          onToggleSave={() => void toggleSaveEpisode(ep)}
                          onToggleQueue={() => toggleQueueEpisode(ep.id)}
                          onToggleOffline={() => toggleOfflineEpisode(ep)}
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
              {/* Featured Premiere Billboard Hero with Arrow Slide */}
              {activeHero && (
                <section
                  aria-label="Featured archive monograph"
                  onMouseEnter={() => setHeroPaused(true)}
                  onMouseLeave={() => setHeroPaused(false)}
                  onFocus={() => setHeroPaused(true)}
                  onBlur={() => setHeroPaused(false)}
                  className="relative rounded-2xl overflow-hidden border border-outline-variant/30 bg-surface-container-low"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[340px]">
                    <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6 relative z-10">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-primary">
                          <span className="uppercase tracking-widest">Featured Monograph</span>
                          <span aria-hidden="true" className="text-outline">
                            ·
                          </span>
                          <span className="text-on-surface-variant font-semibold">
                            {activeHero.discipline}
                          </span>
                          <span aria-hidden="true" className="text-outline">
                            ·
                          </span>
                          <span className="text-on-surface-variant font-semibold tabular-nums">
                            {activeHero.duration ?? activeHero.date}
                          </span>
                        </div>

                        <h2 className="text-2xl sm:text-4xl font-extrabold font-headline tracking-tight leading-tight text-balance max-w-2xl">
                          {activeHero.title}
                        </h2>
                        <p className="text-sm text-on-surface-variant max-w-xl leading-relaxed line-clamp-2">
                          {activeHero.summary}
                        </p>
                      </div>

                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openEpisode(activeHero.id)}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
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
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/30 text-xs font-bold hover:bg-surface-container-highest transition-colors whitespace-nowrap shrink-0"
                          >
                            <span className="material-symbols-outlined text-base">menu_book</span>
                            Read Paper
                          </button>

                          <button
                            type="button"
                            onClick={() => void toggleSaveEpisode(activeHero)}
                            aria-pressed={isHeroSaved}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container border border-outline-variant/30 text-xs font-bold hover:border-primary/50 transition-colors whitespace-nowrap shrink-0"
                          >
                            <span
                              className={`material-symbols-outlined text-base ${
                                isHeroSaved ? "text-primary material-symbols-filled" : ""
                              }`}
                            >
                              {isHeroSaved ? "bookmark_added" : "bookmark_add"}
                            </span>
                            {isHeroSaved ? "Saved" : "Save"}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4 pt-2 border-t border-outline-variant/20">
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
                              className="w-7 h-7 rounded-lg bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface hover:border-primary/60 hover:text-primary transition-colors"
                            >
                              <span className="material-symbols-outlined text-base">
                                chevron_left
                              </span>
                            </button>

                            {heroBillboards.map((item, idx) => (
                              // The button box is the 24px target (WCAG 2.2 SC 2.5.8); only the
                              // inner span is the visible hairline dot.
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
                                      ? "w-7 bg-primary"
                                      : "w-2 bg-outline-variant group-hover:bg-outline"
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
                              className="w-7 h-7 rounded-lg bg-surface-container border border-outline-variant/30 flex items-center justify-center text-on-surface hover:border-primary/60 hover:text-primary transition-colors"
                            >
                              <span className="material-symbols-outlined text-base">
                                chevron_right
                              </span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={handleJumpToLatest}
                            className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            Jump to Latest
                            <span className="material-symbols-outlined text-sm">south</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-5 h-56 lg:h-auto relative min-h-[240px] bg-black">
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
                          sizes="(max-width: 1024px) 100vw, 42vw"
                          className="object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-r from-surface-container-low via-surface-container-low/30 to-transparent hidden lg:block" />
                      <div className="absolute inset-0 bg-gradient-to-t from-surface-container-low via-transparent to-transparent lg:hidden" />
                      <ThumbnailProgressOverlay
                        episode={activeHero}
                        watchedSeconds={heroWatchedSeconds}
                        statusPosition="bottom-right"
                      />
                    </div>
                  </div>
                </section>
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
                      isSaved
                      isQueued={queueIds.includes(ep.id)}
                      isOfflineCached={offlineIds.includes(ep.id)}
                      onCardClick={rememberArchiveScroll}
                      onPlayClick={() => openEpisode(ep.id)}
                      onPreviewClick={() => openPreview(ep, episodes, "My List")}
                      onToggleSave={() => void toggleSaveEpisode(ep)}
                      onToggleQueue={() => toggleQueueEpisode(ep.id)}
                      onToggleOffline={() => toggleOfflineEpisode(ep)}
                    />
                  )}
                />
              )}

              {/* Continue Watching Rail */}
              {resumeWatchingEpisodes.length > 0 && (
                <ArchiveShelfRow
                  title="Continue Watching"
                  subtitle="Pick up right where you left off"
                  episodes={resumeWatchingEpisodes}
                  headerRight={
                    <button
                      type="button"
                      onClick={() => router.push("/library")}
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
                        progressSeconds={watchedSec}
                        isSaved={savedIds.has(ep.id)}
                        isQueued={queueIds.includes(ep.id)}
                        isOfflineCached={offlineIds.includes(ep.id)}
                        isResumeCard
                        onCardClick={rememberArchiveScroll}
                        onPlayClick={() => openEpisode(ep.id)}
                        onPreviewClick={() =>
                          openPreview(ep, resumeWatchingEpisodes, "Continue Watching")
                        }
                        onToggleSave={() => void toggleSaveEpisode(ep)}
                        onToggleQueue={() => toggleQueueEpisode(ep.id)}
                        onToggleOffline={() => toggleOfflineEpisode(ep)}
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

              {/* Free to Watch Rail */}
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
                    progressSeconds={watchProgress[ep.id]}
                    isSaved={savedIds.has(ep.id)}
                    isQueued={queueIds.includes(ep.id)}
                    isOfflineCached={offlineIds.includes(ep.id)}
                    onCardClick={rememberArchiveScroll}
                    onPlayClick={() => openEpisode(ep.id)}
                    onPreviewClick={() => openPreview(ep, sampleEpisodes, "Free to Watch")}
                    onToggleSave={() => void toggleSaveEpisode(ep)}
                    onToggleQueue={() => toggleQueueEpisode(ep.id)}
                    onToggleOffline={() => toggleOfflineEpisode(ep)}
                  />
                )}
              />

              {/* Latest Monographs Rail */}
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
                    badgeText="New"
                    progressSeconds={watchProgress[ep.id]}
                    isSaved={savedIds.has(ep.id)}
                    isQueued={queueIds.includes(ep.id)}
                    isOfflineCached={offlineIds.includes(ep.id)}
                    onCardClick={rememberArchiveScroll}
                    onPlayClick={() => openEpisode(ep.id)}
                    onPreviewClick={() => openPreview(ep, latestEpisodes, "New Releases")}
                    onToggleSave={() => void toggleSaveEpisode(ep)}
                    onToggleQueue={() => toggleQueueEpisode(ep.id)}
                    onToggleOffline={() => toggleOfflineEpisode(ep)}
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

                      <div className="lg:col-span-4 flex">
                        <div className="w-full">
                          <ArchiveShowcaseCard
                            episode={spotlightCompanion}
                            badgeText="Companion Study"
                            badgeAccent="tertiary"
                            progressSeconds={watchProgress[spotlightCompanion.id]}
                            isSaved={savedIds.has(spotlightCompanion.id)}
                            isQueued={queueIds.includes(spotlightCompanion.id)}
                            isOfflineCached={offlineIds.includes(spotlightCompanion.id)}
                            onCardClick={rememberArchiveScroll}
                            onPlayClick={() => openEpisode(spotlightCompanion.id)}
                            onPreviewClick={() =>
                              openPreview(
                                spotlightCompanion,
                                [spotlightLead, spotlightCompanion],
                                `${disciplineSpotlight.discipline} Spotlight`,
                              )
                            }
                            onToggleSave={() => void toggleSaveEpisode(spotlightCompanion)}
                            onToggleQueue={() => toggleQueueEpisode(spotlightCompanion.id)}
                            onToggleOffline={() => toggleOfflineEpisode(spotlightCompanion)}
                          />
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })()}

              {/* All Curated Discipline Arrow-Slide Rails */}
              <div className="space-y-9 pb-10">
                {disciplineSections.map((section) => (
                  <ArchiveShelfRow
                    key={section.discipline}
                    title={section.title}
                    subtitle={section.subtitle}
                    episodes={section.episodes}
                    headerRight={
                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const starter = section.episodes[0];
                            if (starter) {
                              openEpisode(starter.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface hover:border-primary/50 hover:text-primary transition-colors whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-sm material-symbols-filled text-primary">
                            play_arrow
                          </span>
                          Play All
                        </button>
                        <Link
                          href={buildArchiveHref({ discipline: section.discipline })}
                          className="text-xs font-bold text-primary hover:underline flex items-center gap-1 whitespace-nowrap"
                        >
                          Browse {section.discipline}
                          <span className="material-symbols-outlined text-base">chevron_right</span>
                        </Link>
                      </div>
                    }
                    renderCard={(ep) => (
                      <ArchiveShowcaseCard
                        episode={ep}
                        progressSeconds={watchProgress[ep.id]}
                        isSaved={savedIds.has(ep.id)}
                        isQueued={queueIds.includes(ep.id)}
                        isOfflineCached={offlineIds.includes(ep.id)}
                        onCardClick={rememberArchiveScroll}
                        onPlayClick={() => openEpisode(ep.id)}
                        onPreviewClick={() => openPreview(ep, section.episodes, section.discipline)}
                        onToggleSave={() => void toggleSaveEpisode(ep)}
                        onToggleQueue={() => toggleQueueEpisode(ep.id)}
                        onToggleOffline={() => toggleOfflineEpisode(ep)}
                      />
                    )}
                  />
                ))}
              </div>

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
        </main>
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
                  onClick={() => toggleOfflineEpisode(previewEpisode)}
                  aria-pressed={offlineIds.includes(previewEpisode.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold hover:border-primary/50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-base text-emerald-500">
                    {offlineIds.includes(previewEpisode.id) ? "offline_pin" : "download_for_offline"}
                  </span>
                  {offlineIds.includes(previewEpisode.id) ? "In Reading List" : "Save to Reading List"}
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
