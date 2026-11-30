"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import {
  ArchiveShelfRow,
  ArchiveShowcaseCard,
  ThumbnailProgressOverlay,
  ThumbnailStatusBadge,
  downloadEpisodeMonograph,
  formatTimestamp,
  getEpisodeStatusBadge,
  getEpisodeWatchStats,
  getRelatedEpisodes,
  getThumbnailSeed,
  isEpisodeWatched,
  parseEpisodeDate,
  parseReadCount,
  type ArchiveDifficulty,
  type ArchiveEpisode,
} from "./archive-rail";
import type { ArchiveCardItem, DisciplineFacet } from "./catalog-types";
import { resolveResearchCover } from "./cover-art";
import { resolvePlaybackSource } from "./playback-source";
import { WatchPlayer } from "./watch-player";
import {
  clearWatchProgress,
  isResumable,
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
  { videoProvider?: string; videoReference?: string }
> = new Map();

const RELEASE_REMINDERS_KEY = "okkhor-release-reminders-v1";
const ARCHIVE_SCROLL_KEY = "okkhor-archive-scroll-y";

const ARCHIVE_DISCIPLINES = [
  "Computer Vision",
  "Model Training",
  "Genetics",
  "Edge Computing",
  "IoT",
  "CNNs",
  "LLMs",
  "Robotics",
  "Deep Learning",
  "Algorithm",
  "Distributed Systems",
  "Nano Tech",
  "Forgotten Gems",
] as const;

const ARCHIVE_DISCIPLINE_META: Record<string, { title: string; subtitle: string }> = {
  "Computer Vision": {
    title: "Computer Vision",
    subtitle: "3D scene reconstruction, metric depth, and sub-10ms edge perception",
  },
  "Model Training": {
    title: "Model Training",
    subtitle: "Distributed sharding, FP8 numerics, orthogonal optimizers, and RL curricula",
  },
  Genetics: {
    title: "Genetics",
    subtitle: "CRISPR gene drives, spatial transcriptomics, and chromatin reprogramming",
  },
  "Edge Computing": {
    title: "Edge Computing",
    subtitle: "TinyML microcontrollers, NPU compiler tiling, and analog crossbar silicon",
  },
  IoT: {
    title: "IoT",
    subtitle: "LoRaWAN climate telemetry, Matter meshes, and batteryless ambient nodes",
  },
  CNNs: {
    title: "CNNs",
    subtitle: "Modernized ConvNeXt backbones, equivariance, and clinical segmentation",
  },
  LLMs: {
    title: "Large Language Models & Reasoning",
    subtitle: "Frontier architectures, mechanistic interpretability, and long-context synthesis",
  },
  Robotics: {
    title: "Robotics",
    subtitle: "Visuomotor manipulation, tactile skins, and sim-to-real quadrupeds",
  },
  "Deep Learning": {
    title: "Deep Learning",
    subtitle: "Rectified flow matching, selective state spaces, and grokking dynamics",
  },
  Algorithm: {
    title: "Algorithm",
    subtitle: "Sublinear sketches, dynamic graph min-cut, and post-quantum lattice bounds",
  },
  "Distributed Systems": {
    title: "Distributed Systems",
    subtitle: "Deterministic simulation, Multi-Raft pipelining, and local-first CRDT sync",
  },
  "Nano Tech": {
    title: "Nano Tech",
    subtitle: "Roll-to-roll graphene, DNA origami carriers, and atomic-layer 2D channels",
  },
  "Forgotten Gems": {
    title: "Forgotten Gems",
    subtitle: "Overlooked breakthroughs in manuscript guilds, early calculus, and precision craft",
  },
};

const ARCHIVE_CATEGORIES = [
  "Science",
  "Technology",
  "Energy Science",
  "Telecommunication",
  "Data Science",
  "Humanities",
] as const;

const DIFFICULTIES: readonly ArchiveDifficulty[] = ["Beginner", "Intermediate", "Advanced"];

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

const RELEASE_WINDOWS = ["Q1 2025", "Q2 2025", "Q3 2025", "Late 2025"];

type SearchScope = "all" | "title" | "author" | "description";
type SortMode = "relevant" | "reads" | "rating" | "newest" | "duration";
type DifficultyFilter = "All" | ArchiveDifficulty;
type DurationFilter = "All" | "short" | "medium" | "long";

function formatReadCount(reads: number): string {
  if (reads >= 1_000_000) {
    return `${(reads / 1_000_000).toFixed(1)}m`;
  }
  if (reads >= 1_000) {
    return `${Math.round(reads / 100) / 10}k`;
  }
  return String(reads);
}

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
 * Synthesizes the `okhor-new` `Episode` view model from a real published monograph so the Watch
 * screen can render its full episode-oriented UX (difficulty, duration, watch state, queue,
 * offline cache, premieres) on top of this app's real `ArchiveCardItem` catalog.
 */
function toArchiveEpisodes(items: ArchiveCardItem[]): ArchiveEpisode[] {
  return items.map((item, index) => {
    const seed = getThumbnailSeed(item.id);
    const discipline = ARCHIVE_DISCIPLINES[seed % ARCHIVE_DISCIPLINES.length];
    const category = ARCHIVE_CATEGORIES[seed % ARCHIVE_CATEGORIES.length];
    const difficulty = DIFFICULTIES[seed % DIFFICULTIES.length];
    const minutes = 8 + (seed % 22);
    const rating = 4 + (seed % 10) / 10;
    const reads = formatReadCount(1200 + (seed % 180000));
    const summary = item.abstract.trim() || item.summaryBn.trim() || item.title;
    const isComingSoon = index % 11 === 5;
    const takeaways = extractTakeaways(summary);

    if (takeaways.length === 0) {
      takeaways.push(`${item.title} — curated for the Okkhor illuminated research archive.`);
    }

    return {
      id: item.id,
      title: item.title,
      subtitle: item.tags.slice(0, 3).join(" · ") || undefined,
      discipline,
      category,
      duration: `${minutes}m`,
      difficulty,
      rating,
      authors: item.authorName,
      scholarId: item.authorId ?? `scholar-${item.id}`,
      date: formatEpisodeDate(item.publishedAt),
      reads,
      image: resolveResearchCover(item),
      isFreeSample: index % 4 === 0,
      isLatest: index < 6,
      isExclusive: index % 7 === 3,
      isComingSoon,
      releaseWindow: isComingSoon
        ? RELEASE_WINDOWS[seed % RELEASE_WINDOWS.length]
        : undefined,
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
      audioDurationSeconds: minutes * 60,
    };
  });
}

/**
 * The Watch catalog: sticky archive index sidebar with a mobile drawer, scoped search,
 * difficulty/length/offline/unwatched facets, removable active chips, an auto-rotating featured
 * billboard with a muted preview, Continue Watching / Free to Watch / Trending Now / New Releases /
 * Okkhor Exclusives / Coming Soon rails, the Energy Science spotlight, all 13 discipline rails, a
 * floating back-to-top control, and the Quick-Peek preview modal with row navigation and "More like
 * this".
 *
 * The catalog is the app's real published monographs (`listPublishedItems`) and the Library save
 * action hits the real `POST /api/library/items` endpoint. Personal state (resume position, Up Next
 * queue, offline list) comes from this device through `watch-state`, so a first-time visitor sees no
 * fabricated progress and a returning visitor sees their own.
 *
 * A row with no items is never rendered.
 */
export function WatchScreen({
  items,
  initialSavedIds,
  isAuthenticated,
  initialQuery = "",
  initialTag = "ALL",
  heroPlaybackByItemId = EMPTY_HERO_PLAYBACK,
}: {
  items: ArchiveCardItem[];
  initialSavedIds: string[];
  isAuthenticated: boolean;
  initialQuery?: string;
  initialTag?: string;
  disciplines?: DisciplineFacet[];
  heroPlaybackByItemId?: ReadonlyMap<
    string,
    { videoProvider?: string; videoReference?: string }
  >;
}) {
  const router = useRouter();
  const { showToast } = useScholarOsChrome();

  const episodes = useMemo(() => toArchiveEpisodes(items), [items]);

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedFilter, setSelectedFilter] = useState(
    initialTag && initialTag !== "ALL" ? initialTag : "All",
  );
  const [searchScope, setSearchScope] = useState<SearchScope>("all");
  const [sortMode, setSortMode] = useState<SortMode>("relevant");
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>("All");
  const [durationFilter, setDurationFilter] = useState<DurationFilter>("All");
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
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [offlineIds, setOfflineIds] = useState<string[]>([]);
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>({});
  const [releaseReminderIds, setReleaseReminderIds] = useState<string[]>([]);

  const recentSectionRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const previewModalScrollRef = useRef<HTMLDivElement>(null);

  const previewEpisode = previewContext?.list[previewContext.index] ?? null;

  const previewRelated = useMemo(
    () => (previewEpisode ? getRelatedEpisodes(previewEpisode, episodes, 6) : []),
    [previewEpisode, episodes],
  );

  // Restore the previously persisted release reminders after hydration.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RELEASE_REMINDERS_KEY);
      if (!raw) {
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setReleaseReminderIds(parsed.filter((value): value is string => typeof value === "string"));
      }
    } catch {
      // Ignore storage access errors in restricted browsing contexts.
    }
  }, []);

  // Personal state is device-local and read after hydration, so the server render and the first
  // client render agree (`ADR-002`) and a first-time visitor starts genuinely empty.
  useEffect(() => {
    setQueueIds(readUpNext());
    setOfflineIds(readOffline());

    const stored = readWatchProgress();
    const progress: Record<string, number> = {};

    for (const [episodeId, entry] of Object.entries(stored)) {
      if (isResumable(entry)) {
        progress[episodeId] = entry.positionSeconds;
      }
    }

    setWatchProgress(progress);
  }, []);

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
        if (searchQuery) {
          setSearchQuery("");
        } else {
          searchInputRef.current?.blur();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [searchQuery, previewContext]);

  const openEpisode = (episodeId: string) => {
    try {
      window.sessionStorage.setItem(ARCHIVE_SCROLL_KEY, String(window.scrollY));
    } catch {
      // Ignore storage errors.
    }
    router.push(`/archive/${episodeId}`);
  };

  const openPreview = (episode: ArchiveEpisode, list: ArchiveEpisode[], label: string) => {
    const idx = Math.max(
      0,
      list.findIndex((entry) => entry.id === episode.id),
    );
    setPreviewContext({ list, index: idx, label });
  };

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
        ? `Removed the offline copy of ${episode.title}.`
        : `Saved ${episode.title} for offline viewing.`,
      exists ? "info" : "success",
    );
    persistOffline(
      exists
        ? offlineIds.filter((id) => id !== episode.id)
        : [...offlineIds, episode.id],
    );
  };

  const toggleReleaseReminder = (episode: ArchiveEpisode) => {
    setReleaseReminderIds((prev) => {
      const exists = prev.includes(episode.id);
      const next = exists ? prev.filter((id) => id !== episode.id) : [...prev, episode.id];
      try {
        window.localStorage.setItem(RELEASE_REMINDERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      showToast(
        exists
          ? `Removed the release reminder for ${episode.title}.`
          : `Reminder set for ${episode.title} (${episode.releaseWindow ?? "Coming Soon"}).`,
        exists ? "info" : "success",
      );
      return next;
    });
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
    if (!isAuthenticated) {
      showToast("Sign in to save research items to your personal library.", "info");
      return;
    }

    const currentlySaved = savedIds.has(episode.id);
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
    }
  }

  const isSearching = searchQuery.trim().length > 0;
  const hasActiveFacets =
    difficultyFilter !== "All" ||
    durationFilter !== "All" ||
    offlineOnly ||
    unwatchedOnly;
  const isFilteredView = isSearching || selectedFilter !== "All" || hasActiveFacets;

  const activeFilterCount =
    (selectedFilter !== "All" ? 1 : 0) +
    (difficultyFilter !== "All" ? 1 : 0) +
    (durationFilter !== "All" ? 1 : 0) +
    (offlineOnly ? 1 : 0) +
    (unwatchedOnly ? 1 : 0);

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

  const trendingEpisodes = useMemo(
    () =>
      [...episodes]
        .sort((a, b) => parseReadCount(b.reads) - parseReadCount(a.reads))
        .slice(0, 12),
    [episodes],
  );

  const sampleEpisodes = useMemo(
    () => episodes.filter((ep) => ep.isFreeSample),
    [episodes],
  );

  const latestEpisodes = useMemo(() => episodes.filter((ep) => ep.isLatest), [episodes]);

  const customQueueEpisodes = useMemo(
    () =>
      queueIds
        .map((id) => episodes.find((ep) => ep.id === id))
        .filter((ep): ep is ArchiveEpisode => Boolean(ep)),
    [queueIds, episodes],
  );

  const exclusiveEpisodes = useMemo(
    () => episodes.filter((ep) => ep.isExclusive && !ep.isComingSoon),
    [episodes],
  );

  const comingSoonEpisodes = useMemo(
    () => episodes.filter((ep) => ep.isComingSoon),
    [episodes],
  );

  const disciplineCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ep of episodes) {
      const key = ep.discipline.toLowerCase();
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [episodes]);

  const unwatchedCount = useMemo(
    () => episodes.filter((ep) => !isEpisodeWatched(ep, watchProgress[ep.id])).length,
    [episodes, watchProgress],
  );

  const filteredEpisodes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const offlineSet = new Set(offlineIds);
    const list = episodes.filter((ep) => {
      const filterLower = selectedFilter.toLowerCase();
      const watchedSec = watchProgress[ep.id] ?? 0;
      const matchesFilter =
        selectedFilter === "All" ||
        (selectedFilter === "Continue Watching" &&
          watchedSec > 0 &&
          !isEpisodeWatched(ep, watchedSec)) ||
        (selectedFilter === "Trending Now" && parseReadCount(ep.reads) >= 12000) ||
        (selectedFilter === "Free to Watch" && Boolean(ep.isFreeSample)) ||
        (selectedFilter === "New Releases" && Boolean(ep.isLatest)) ||
        (selectedFilter === "Exclusive" && Boolean(ep.isExclusive)) ||
        (selectedFilter === "Coming Soon" && Boolean(ep.isComingSoon)) ||
        (selectedFilter === "Saved" && savedIds.has(ep.id)) ||
        (selectedFilter === "Up Next" && queueIds.includes(ep.id)) ||
        ep.discipline.toLowerCase() === filterLower ||
        ep.category.toLowerCase() === filterLower;

      if (!matchesFilter) {
        return false;
      }

      if (difficultyFilter !== "All" && ep.difficulty !== difficultyFilter) {
        return false;
      }

      if (durationFilter !== "All") {
        const mins = Math.round((ep.audioDurationSeconds || 600) / 60);
        if (durationFilter === "short" && mins >= 15) return false;
        if (durationFilter === "medium" && (mins < 15 || mins > 20)) return false;
        if (durationFilter === "long" && mins <= 20) return false;
      }

      if (offlineOnly && !offlineSet.has(ep.id)) {
        return false;
      }

      if (unwatchedOnly && isEpisodeWatched(ep, watchedSec)) {
        return false;
      }

      if (!query) {
        return true;
      }

      const titleMatch = ep.title.toLowerCase().includes(query);
      const authorMatch = ep.authors.toLowerCase().includes(query);
      const descriptionMatch =
        ep.summary.toLowerCase().includes(query) ||
        (ep.subtitle?.toLowerCase().includes(query) ?? false);

      return searchScope === "title"
        ? titleMatch
        : searchScope === "author"
          ? authorMatch
          : searchScope === "description"
            ? descriptionMatch
            : titleMatch || authorMatch || descriptionMatch;
    });

    if (sortMode === "reads" || (sortMode === "relevant" && selectedFilter === "Trending Now")) {
      return [...list].sort((a, b) => parseReadCount(b.reads) - parseReadCount(a.reads));
    }
    if (sortMode === "rating") {
      return [...list].sort((a, b) => b.rating - a.rating);
    }
    if (sortMode === "newest") {
      return [...list].sort((a, b) => parseEpisodeDate(b.date) - parseEpisodeDate(a.date));
    }
    if (sortMode === "duration") {
      return [...list].sort((a, b) => a.audioDurationSeconds - b.audioDurationSeconds);
    }
    if (selectedFilter === "Continue Watching") {
      return [...list].sort(
        (a, b) => (watchProgress[b.id] ?? 0) - (watchProgress[a.id] ?? 0),
      );
    }
    return list;
  }, [
    episodes,
    searchQuery,
    searchScope,
    selectedFilter,
    savedIds,
    queueIds,
    watchProgress,
    sortMode,
    difficultyFilter,
    durationFilter,
    offlineOnly,
    unwatchedOnly,
    offlineIds,
  ]);

  const activeHero = heroBillboards[heroIndex % heroBillboards.length] ?? episodes[0];
  const heroWatchedSeconds = activeHero ? watchProgress[activeHero.id] ?? 0 : 0;
  const isHeroSaved = activeHero ? savedIds.has(activeHero.id) : false;

  const energySpotlight = episodes[15] ?? episodes[episodes.length - 1] ?? episodes[0];
  const batterySpotlight = episodes[16] ?? episodes[episodes.length - 1] ?? episodes[0];

  const disciplineSections = useMemo(
    () =>
      ARCHIVE_DISCIPLINES.map((disc) => {
        const meta = ARCHIVE_DISCIPLINE_META[disc] ?? {
          title: disc,
          subtitle: `Curated research monographs and studio briefings in ${disc}`,
        };
        const sectionEpisodes = episodes.filter(
          (ep) => ep.discipline.toLowerCase() === disc.toLowerCase(),
        );
        return {
          discipline: disc,
          title: meta.title,
          subtitle: meta.subtitle,
          episodes: sectionEpisodes,
        };
      }).filter((section) => section.episodes.length > 0),
    [episodes],
  );

  const offlineCachedCount = offlineIds.length;

  const primaryIndexTabs = [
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
    { label: "Trending Now", icon: "trending_up" },
    { label: "Free to Watch", icon: "auto_awesome" },
    { label: "New Releases", icon: "schedule" },
    { label: "Exclusive", icon: "workspace_premium", count: exclusiveEpisodes.length },
    { label: "Coming Soon", icon: "upcoming", count: comingSoonEpisodes.length },
    { label: "Saved", icon: "bookmark", count: savedIds.size },
    { label: "Energy Science", icon: "bolt" },
    { label: "Telecommunication", icon: "cell_tower" },
    { label: "Data Science", icon: "analytics" },
  ];

  const resetAllFilters = () => {
    setSelectedFilter("All");
    setSearchQuery("");
    setDifficultyFilter("All");
    setDurationFilter("All");
    setOfflineOnly(false);
    setUnwatchedOnly(false);
    setSearchScope("all");
    setSortMode("relevant");
  };

  const handleSelectSidebarFilter = (label: string) => {
    setSelectedFilter(label);
    setMobileFiltersOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleJumpToLatest = () => {
    resetAllFilters();
    window.setTimeout(() => {
      recentSectionRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  const activeChips: { key: string; label: string; onClear: () => void }[] = [];
  if (selectedFilter !== "All") {
    activeChips.push({
      key: "filter",
      label: `Index: ${selectedFilter}`,
      onClear: () => setSelectedFilter("All"),
    });
  }
  if (difficultyFilter !== "All") {
    activeChips.push({
      key: "difficulty",
      label: `Level: ${difficultyFilter}`,
      onClear: () => setDifficultyFilter("All"),
    });
  }
  if (durationFilter !== "All") {
    const lengthLabel =
      durationFilter === "short" ? "< 15m" : durationFilter === "medium" ? "15–20m" : "20m+";
    activeChips.push({
      key: "duration",
      label: `Length: ${lengthLabel}`,
      onClear: () => setDurationFilter("All"),
    });
  }
  if (offlineOnly) {
    activeChips.push({ key: "offline", label: "Offline Ready", onClear: () => setOfflineOnly(false) });
  }
  if (unwatchedOnly) {
    activeChips.push({ key: "unwatched", label: "Unwatched Only", onClear: () => setUnwatchedOnly(false) });
  }
  if (isSearching) {
    activeChips.push({
      key: "query",
      label: `Search: "${searchQuery.trim()}"`,
      onClear: () => setSearchQuery(""),
    });
  }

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
          {ARCHIVE_DISCIPLINES.map((disc) => {
            const count = disciplineCounts[disc.toLowerCase()] ?? 0;
            const isActive = selectedFilter === disc;
            return (
              <button
                key={disc}
                type="button"
                onClick={() => handleSelectSidebarFilter(disc)}
                aria-pressed={isActive}
                className={`flex items-center justify-between gap-2 text-left px-3 py-1.5 rounded-lg text-xs transition-colors ${
                  isActive
                    ? "bg-tertiary/15 text-tertiary font-bold"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <span className="truncate">{disc}</span>
                {count > 0 && (
                  <span className="text-[10px] font-mono tabular-nums text-outline shrink-0">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  const pageHeader = (
    <header className="space-y-2">
      <h1 className="font-headline text-2xl sm:text-4xl font-extrabold tracking-tight text-on-surface">
        {selectedFilter === "All" ? "Watch" : selectedFilter}
      </h1>
      <p className="text-sm text-on-surface-variant max-w-2xl">
        Research-paper-backed video explainers, with bilingual Bangla notes and the original study
        linked on every page. Free to watch without signing in.
      </p>
    </header>
  );

  if (episodes.length === 0) {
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

          {/* Top Real-Time Archive Search Bar + Multi-Facet Chips */}
          <section aria-label="Archive article search and filters" className="space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center gap-3">
              <div className="relative flex-1 flex items-center">
                <span className="material-symbols-outlined text-xl text-primary absolute left-4 pointer-events-none">
                  search
                </span>
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  aria-label="Search papers, topics, or authors"
                  placeholder="Search papers, authors, or topics... (Press / to focus)"
                  className="w-full pl-12 pr-28 py-3 rounded-xl bg-surface-container border border-outline-variant/35 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary transition-colors"
                />
                <div className="absolute right-3 flex items-center gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-on-surface-variant">
                    {filteredEpisodes.length} {filteredEpisodes.length === 1 ? "title" : "titles"}
                  </span>
                  {isSearching && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search query"
                      className="p-1 rounded-lg bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                role="group"
                aria-label="Search fields"
                className="flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant/25 overflow-x-auto no-scrollbar shrink-0"
              >
                {(
                  [
                    { id: "all", label: "All Fields" },
                    { id: "title", label: "Title" },
                    { id: "author", label: "Author" },
                    { id: "description", label: "Abstract" },
                  ] as const
                ).map((scope) => (
                  <button
                    key={scope.id}
                    type="button"
                    onClick={() => setSearchScope(scope.id)}
                    aria-pressed={searchScope === scope.id}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      searchScope === scope.id
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                    }`}
                  >
                    {scope.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Multi-Facet Filter Bar: Difficulty, Duration, Offline & Unwatched */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant/25">
                  {(["All", "Beginner", "Intermediate", "Advanced"] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDifficultyFilter(level)}
                      aria-pressed={difficultyFilter === level}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        difficultyFilter === level
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {level === "All" ? "All Levels" : level}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant/25">
                  {(
                    [
                      { id: "All", label: "Any Length" },
                      { id: "short", label: "< 15m" },
                      { id: "medium", label: "15–20m" },
                      { id: "long", label: "20m+" },
                    ] as const
                  ).map((bucket) => (
                    <button
                      key={bucket.id}
                      type="button"
                      onClick={() => setDurationFilter(bucket.id)}
                      aria-pressed={durationFilter === bucket.id}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                        durationFilter === bucket.id
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>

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
                  <span>Offline Ready</span>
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

            {/* Individual Removable Active Filter Chips */}
            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                    {isSearching
                      ? `Results for "${searchQuery.trim()}"`
                      : selectedFilter !== "All"
                        ? selectedFilter
                        : "Filtered Monographs"}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                    Showing {filteredEpisodes.length}{" "}
                    {filteredEpisodes.length === 1 ? "monograph" : "monographs"}
                    {selectedFilter !== "All" && isSearching ? ` inside ${selectedFilter}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <label htmlFor="archive-sort-select" className="text-xs text-on-surface-variant">
                    Sort:
                  </label>
                  <select
                    id="archive-sort-select"
                    value={sortMode}
                    onChange={(event) => setSortMode(event.target.value as SortMode)}
                    className="px-2.5 py-1.5 rounded-lg bg-surface-container border border-outline-variant/30 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary"
                  >
                    <option value="relevant">Relevant</option>
                    <option value="reads">Most Read</option>
                    <option value="rating">Highest Rated</option>
                    <option value="newest">Newest</option>
                    <option value="duration">Shortest First</option>
                  </select>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-3 py-1.5 rounded-lg bg-surface-container-high text-xs font-bold text-primary hover:bg-surface-container-highest transition-colors whitespace-nowrap shrink-0"
                  >
                    Reset View
                  </button>
                </div>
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
                      ? "You have not cached any monographs for offline reading yet. Click the download icon on any card to save it offline."
                      : "Try adjusting your difficulty, length, or search query, or reset all active filters."}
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
                        isReminderSet={releaseReminderIds.includes(ep.id)}
                        searchQuery={searchQuery}
                        showSummary={isSearching}
                        isResumeCard={isResume}
                        onCardClick={() =>
                          isResume ? openEpisode(ep.id) : openEpisode(ep.id)
                        }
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
                        onToggleReminder={() => toggleReleaseReminder(ep)}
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
                            {activeHero.duration} · {activeHero.rating.toFixed(1)} ★ ·{" "}
                            {activeHero.reads} reads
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
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setHeroIndex(idx)}
                                aria-label={`Spotlight ${item.title}`}
                                className={`h-1.5 rounded-full transition-all ${
                                  idx === heroIndex % heroBillboards.length
                                    ? "w-7 bg-primary"
                                    : "w-2 bg-outline-variant hover:bg-outline"
                                }`}
                              />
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
                      <WatchPlayer
                        key={activeHero.id}
                        id={activeHero.id}
                        title={activeHero.title}
                        posterSrc={activeHero.image}
                        source={resolvePlaybackSource({
                          videoProvider: heroPlaybackByItemId.get(activeHero.id)?.videoProvider,
                          videoReference: heroPlaybackByItemId.get(activeHero.id)?.videoReference,
                        })}
                        captions={[]}
                        autoplayMuted
                        compact
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-surface-container-low via-surface-container-low/30 to-transparent hidden lg:block" />
                      <div className="absolute inset-0 bg-gradient-to-t from-surface-container-low via-transparent to-transparent lg:hidden" />
                      {(() => {
                        const heroBadge = getEpisodeStatusBadge(activeHero);
                        return heroBadge ? (
                          <div className="absolute top-4 right-4 z-10">
                            <ThumbnailStatusBadge
                              status={heroBadge.status}
                              releaseWindow={heroBadge.releaseWindow}
                              showReleaseWindow
                            />
                          </div>
                        ) : null;
                      })()}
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
                      onCardClick={() => openEpisode(ep.id)}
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
                        onCardClick={() => openEpisode(ep.id)}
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
                    onCardClick={() => openEpisode(ep.id)}
                    onPlayClick={() => openEpisode(ep.id)}
                    onPreviewClick={() => openPreview(ep, sampleEpisodes, "Free to Watch")}
                    onToggleSave={() => void toggleSaveEpisode(ep)}
                    onToggleQueue={() => toggleQueueEpisode(ep.id)}
                    onToggleOffline={() => toggleOfflineEpisode(ep)}
                  />
                )}
              />

              {/* Trending Rail */}
              <ArchiveShelfRow
                title="Trending Now"
                subtitle="Most-read lectures and breakthroughs across the archive this week"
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
                  <ArchiveShowcaseCard
                    episode={ep}
                    badgeText={`#${idx + 1} Trending`}
                    badgeAccent={idx === 0 ? "primary" : "default"}
                    progressSeconds={watchProgress[ep.id]}
                    isSaved={savedIds.has(ep.id)}
                    isQueued={queueIds.includes(ep.id)}
                    isOfflineCached={offlineIds.includes(ep.id)}
                    onCardClick={() => openEpisode(ep.id)}
                    onPlayClick={() => openEpisode(ep.id)}
                    onPreviewClick={() => openPreview(ep, trendingEpisodes, "Trending Now")}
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
                    onCardClick={() => openEpisode(ep.id)}
                    onPlayClick={() => openEpisode(ep.id)}
                    onPreviewClick={() => openPreview(ep, latestEpisodes, "New Releases")}
                    onToggleSave={() => void toggleSaveEpisode(ep)}
                    onToggleQueue={() => toggleQueueEpisode(ep.id)}
                    onToggleOffline={() => toggleOfflineEpisode(ep)}
                    isReminderSet={releaseReminderIds.includes(ep.id)}
                    onToggleReminder={() => toggleReleaseReminder(ep)}
                  />
                )}
              />

              {/* Okkhor Exclusives Carousel */}
              {exclusiveEpisodes.length > 0 && (
                <ArchiveShelfRow
                  title="Okkhor Exclusives"
                  subtitle="Flagship fellow monographs, archival reconstructions, and original studio briefings"
                  episodes={exclusiveEpisodes}
                  headerRight={
                    <button
                      type="button"
                      onClick={() => handleSelectSidebarFilter("Exclusive")}
                      className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      Browse Exclusives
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
                      isReminderSet={releaseReminderIds.includes(ep.id)}
                      onCardClick={() => openEpisode(ep.id)}
                      onPlayClick={() => openEpisode(ep.id)}
                      onPreviewClick={() => openPreview(ep, exclusiveEpisodes, "Okkhor Exclusives")}
                      onToggleSave={() => void toggleSaveEpisode(ep)}
                      onToggleQueue={() => toggleQueueEpisode(ep.id)}
                      onToggleOffline={() => toggleOfflineEpisode(ep)}
                      onToggleReminder={() => toggleReleaseReminder(ep)}
                    />
                  )}
                />
              )}

              {/* Coming Soon Premieres Carousel */}
              {comingSoonEpisodes.length > 0 && (
                <ArchiveShelfRow
                  title="Coming Soon"
                  subtitle="Upcoming studio monographs in final peer review — set reminders or preview abstracts"
                  episodes={comingSoonEpisodes}
                  headerRight={
                    <button
                      type="button"
                      onClick={() => handleSelectSidebarFilter("Coming Soon")}
                      className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      View Schedule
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
                      isReminderSet={releaseReminderIds.includes(ep.id)}
                      onCardClick={() => openPreview(ep, comingSoonEpisodes, "Coming Soon")}
                      onPlayClick={() => openPreview(ep, comingSoonEpisodes, "Coming Soon")}
                      onPreviewClick={() => openPreview(ep, comingSoonEpisodes, "Coming Soon")}
                      onToggleSave={() => void toggleSaveEpisode(ep)}
                      onToggleQueue={() => toggleQueueEpisode(ep.id)}
                      onToggleOffline={() => toggleOfflineEpisode(ep)}
                      onToggleReminder={() => toggleReleaseReminder(ep)}
                    />
                  )}
                />
              )}

              {/* Energy Science Spotlight */}
              <section className="space-y-4">
                <div>
                  <h2 className="text-xl font-extrabold font-headline">Energy Science Spotlight</h2>
                  <p className="text-xs text-on-surface-variant">
                    Editorial monograph highlight and companion peer study
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  <div className="lg:col-span-8 rounded-2xl bg-surface-container border border-outline-variant/30 overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
                    <div className="md:col-span-5 aspect-[16/10] md:aspect-auto relative min-h-[200px]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={energySpotlight.image}
                        alt={energySpotlight.title}
                        className="w-full h-full object-cover"
                      />
                      {(() => {
                        const spotBadge = getEpisodeStatusBadge(energySpotlight);
                        return spotBadge ? (
                          <div className="absolute top-3 left-3 z-10">
                            <ThumbnailStatusBadge
                              status={spotBadge.status}
                              releaseWindow={spotBadge.releaseWindow}
                            />
                          </div>
                        ) : null;
                      })()}
                      <ThumbnailProgressOverlay
                        episode={energySpotlight}
                        watchedSeconds={watchProgress[energySpotlight.id]}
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
                            {energySpotlight.duration}
                          </span>
                        </div>
                        <h3 className="font-headline font-bold text-lg text-on-surface text-balance">
                          {energySpotlight.title}
                        </h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          {energySpotlight.summary}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => openEpisode(energySpotlight.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold hover:opacity-95 whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-base material-symbols-filled">
                            play_arrow
                          </span>
                          {getEpisodeWatchStats(energySpotlight, watchProgress[energySpotlight.id])
                            .isInProgress
                            ? `Resume at ${formatTimestamp(watchProgress[energySpotlight.id])}`
                            : "Watch"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEpisode(energySpotlight.id)}
                          className="px-4 py-2 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold hover:bg-surface-container-highest whitespace-nowrap"
                        >
                          Read Paper
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            downloadEpisodeMonograph(energySpotlight);
                            showToast(
                              `Downloaded the printable monograph for ${energySpotlight.title}.`,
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
                        episode={batterySpotlight}
                        badgeText="Companion Study"
                        badgeAccent="tertiary"
                        progressSeconds={watchProgress[batterySpotlight.id]}
                        isSaved={savedIds.has(batterySpotlight.id)}
                        isQueued={queueIds.includes(batterySpotlight.id)}
                        isOfflineCached={offlineIds.includes(batterySpotlight.id)}
                        onCardClick={() => openEpisode(batterySpotlight.id)}
                        onPlayClick={() => openEpisode(batterySpotlight.id)}
                        onPreviewClick={() =>
                          openPreview(
                            batterySpotlight,
                            [energySpotlight, batterySpotlight],
                            "Energy Science Spotlight",
                          )
                        }
                        onToggleSave={() => void toggleSaveEpisode(batterySpotlight)}
                        onToggleQueue={() => toggleQueueEpisode(batterySpotlight.id)}
                        onToggleOffline={() => toggleOfflineEpisode(batterySpotlight)}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* All Curated Discipline Arrow-Slide Rails */}
              <div className="space-y-9 pb-10">
                {disciplineSections.map((section) => (
                  <ArchiveShelfRow
                    key={section.discipline}
                    title={section.title}
                    subtitle={section.subtitle}
                    episodes={section.episodes}
                    headerRight={
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const playable = section.episodes.filter((ep) => !ep.isComingSoon);
                            const starter = playable[0] ?? section.episodes[0];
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
                        <button
                          type="button"
                          onClick={() => handleSelectSidebarFilter(section.discipline)}
                          className="text-xs font-bold text-primary hover:underline flex items-center gap-1 whitespace-nowrap"
                        >
                          Browse {section.discipline}
                          <span className="material-symbols-outlined text-base">chevron_right</span>
                        </button>
                      </div>
                    }
                    renderCard={(ep) => (
                      <ArchiveShowcaseCard
                        episode={ep}
                        progressSeconds={watchProgress[ep.id]}
                        isSaved={savedIds.has(ep.id)}
                        isQueued={queueIds.includes(ep.id)}
                        isOfflineCached={offlineIds.includes(ep.id)}
                        isReminderSet={releaseReminderIds.includes(ep.id)}
                        onCardClick={() =>
                          ep.isComingSoon
                            ? openPreview(ep, section.episodes, section.discipline)
                            : openEpisode(ep.id)
                        }
                        onPlayClick={() => openEpisode(ep.id)}
                        onPreviewClick={() => openPreview(ep, section.episodes, section.discipline)}
                        onToggleSave={() => void toggleSaveEpisode(ep)}
                        onToggleQueue={() => toggleQueueEpisode(ep.id)}
                        onToggleOffline={() => toggleOfflineEpisode(ep)}
                        onToggleReminder={() => toggleReleaseReminder(ep)}
                      />
                    )}
                  />
                ))}
              </div>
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
          onClick={() => setPreviewContext(null)}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-okkhor-fade-in"
        >
          <div
            ref={previewModalScrollRef}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto custom-scrollbar rounded-2xl bg-surface-container border border-outline-variant/35 shadow-2xl my-auto"
          >
            <div className="aspect-[16/9] relative bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewEpisode.image}
                alt={previewEpisode.title}
                className="w-full h-full object-cover"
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
                {(() => {
                  const previewBadge = getEpisodeStatusBadge(previewEpisode);
                  return previewBadge ? (
                    <ThumbnailStatusBadge
                      status={previewBadge.status}
                      releaseWindow={previewBadge.releaseWindow}
                      showReleaseWindow
                    />
                  ) : null;
                })()}
              </div>

              <button
                type="button"
                onClick={() => setPreviewContext(null)}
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
                  <span>{previewEpisode.difficulty}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {previewEpisode.duration} · {previewEpisode.rating.toFixed(1)} ★ ·{" "}
                    {previewEpisode.reads} reads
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
                {previewEpisode.isComingSoon ? (
                  <button
                    type="button"
                    onClick={() => toggleReleaseReminder(previewEpisode)}
                    aria-pressed={releaseReminderIds.includes(previewEpisode.id)}
                    className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                      releaseReminderIds.includes(previewEpisode.id)
                        ? "bg-indigo-600 text-white border border-indigo-400/50"
                        : "bg-primary text-on-primary hover:opacity-95"
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-base ${
                        releaseReminderIds.includes(previewEpisode.id)
                          ? "material-symbols-filled"
                          : ""
                      }`}
                    >
                      {releaseReminderIds.includes(previewEpisode.id)
                        ? "notifications_active"
                        : "notifications"}
                    </span>
                    {releaseReminderIds.includes(previewEpisode.id)
                      ? `Reminder Set (${previewEpisode.releaseWindow ?? "Upcoming"})`
                      : `Notify Me (${previewEpisode.releaseWindow ?? "Coming Soon"})`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const episodeId = previewEpisode.id;
                      setPreviewContext(null);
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
                )}

                <button
                  type="button"
                  onClick={() => {
                    const episodeId = previewEpisode.id;
                    setPreviewContext(null);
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
                  {offlineIds.includes(previewEpisode.id) ? "Offline" : "Save Offline"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const currentlyWatched = isEpisodeWatched(
                      previewEpisode,
                      watchProgress[previewEpisode.id],
                    );
                    setWatchProgressFor(
                      previewEpisode.id,
                      currentlyWatched ? 0 : previewEpisode.audioDurationSeconds,
                    );

                    const video = document.querySelector("video");
                    if (video && video.duration > 0) {
                      writeWatchProgress(previewEpisode.id, video.currentTime, video.duration);
                    }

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
                        Related monographs in {previewEpisode.discipline} &amp;{" "}
                        {previewEpisode.category}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const targetDiscipline = previewEpisode.discipline;
                        setPreviewContext(null);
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
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={rel.image}
                              alt={rel.title}
                              className="w-full h-full object-cover group-hover/rel:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />
                            <div className="absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1 max-w-[calc(100%-3rem)]">
                              <span className="px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold uppercase tracking-wider">
                                {rel.discipline}
                              </span>
                              {(() => {
                                const relBadge = getEpisodeStatusBadge(rel);
                                return relBadge ? (
                                  <ThumbnailStatusBadge
                                    status={relBadge.status}
                                    releaseWindow={relBadge.releaseWindow}
                                    compact
                                  />
                                ) : null;
                              })()}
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
                                setPreviewContext(null);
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
                              <span>
                                {rel.duration} · {rel.difficulty}
                              </span>
                              <span>{rel.rating.toFixed(1)} ★</span>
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
