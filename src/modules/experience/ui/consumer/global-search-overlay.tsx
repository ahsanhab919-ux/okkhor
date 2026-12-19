"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type SearchResultRow = {
  id: string;
  kind: "research" | "thread";
  title: string;
  excerpt: string;
  href?: string;
  tags?: string[];
  category?: string;
};

export type QuickDestinationKey = "watch" | "scholars" | "home" | "community" | "sessions" | "library";
export type QuickDestinationLabels = Record<QuickDestinationKey, { label: string; hint: string }>;

/** English fallback; the shell supplies localized copy via `quickDestinationLabels`. */
export const DEFAULT_QUICK_DESTINATION_LABELS: QuickDestinationLabels = {
  watch: { label: "Watch", hint: "Browse the video catalog" },
  scholars: { label: "Scholars Directory", hint: "Explore verified researchers" },
  home: { label: "Learner Home", hint: "Personalized reading desk" },
  community: { label: "Community Hub", hint: "Peer discussions & debates" },
  sessions: { label: "Journal Club Sessions", hint: "Live reading groups" },
  library: { label: "Saved Library", hint: "Your bookmarked works" },
};

const QUICK_DESTINATIONS = [
  { key: "watch", href: "/archive", icon: "auto_stories", requiresAuth: false },
  { key: "scholars", href: "/scholars", icon: "school", requiresAuth: false },
  { key: "home", href: "/home", icon: "home", requiresAuth: true },
  { key: "community", href: "/community", icon: "forum", requiresAuth: true },
  { key: "sessions", href: "/sessions", icon: "event", requiresAuth: true },
  { key: "library", href: "/library", icon: "bookmark", requiresAuth: true },
] as const;

/**
 * Ported `okhor-new` Cmd/Ctrl+K global search overlay, backed by Okkhor's real `GET /api/search`
 * (authenticated) and `GET /api/archive/search` (public published research) endpoints.
 */
export function GlobalSearchOverlay({
  open,
  onClose,
  isAuthenticated = false,
  quickDestinationLabels = DEFAULT_QUICK_DESTINATION_LABELS,
}: {
  open: boolean;
  onClose: () => void;
  isAuthenticated?: boolean;
  quickDestinationLabels?: QuickDestinationLabels;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
      setResults([]);
      setErrorMessage(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const trimmed = query.trim();

    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    const endpoint = isAuthenticated ? "/api/search" : "/api/archive/search";

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`${endpoint}?q=${encodeURIComponent(trimmed)}&limit=8`, {
          credentials: "include",
        });

        if (cancelled) {
          return;
        }

        if (!response.ok) {
          setResults([]);
          setErrorMessage("Archive search is temporarily unavailable. Try again shortly.");
          return;
        }

        const payload = (await response.json()) as {
          hits?: SearchResultRow[];
          results?: SearchResultRow[];
        };
        const rows = Array.isArray(payload.hits)
          ? payload.hits
          : Array.isArray(payload.results)
            ? payload.results
            : [];

        if (!cancelled) {
          setResults(rows);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setErrorMessage("Network error while searching the archive.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, isAuthenticated]);

  if (!open) {
    return null;
  }

  function navigateTo(href: string) {
    onClose();
    router.push(href);
  }

  function fullSearchHref(trimmedQuery: string) {
    return isAuthenticated
      ? `/search?q=${encodeURIComponent(trimmedQuery)}`
      : `/archive?q=${encodeURIComponent(trimmedQuery)}`;
  }

  const visibleDestinations = QUICK_DESTINATIONS.filter(
    (dest) => !dest.requiresAuth || isAuthenticated,
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global archive search"
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-surface-container border border-outline-variant/30 shadow-2xl overflow-hidden animate-okkhor-slide-up"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-outline-variant/20">
          <span className="material-symbols-outlined text-primary">search</span>
          <input
            ref={inputRef}
            type="search"
            id="global-search"
            name="q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onClose();
              } else if (event.key === "Enter" && query.trim()) {
                navigateTo(fullSearchHref(query.trim()));
              }
            }}
            placeholder={
              isAuthenticated
                ? "Search manuscripts, Bangla summaries, topics, or discussions…"
                : "Search published manuscripts, Bangla summaries, or topics…"
            }
            className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-outline focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-surface-container-high text-[10px] font-bold text-on-surface-variant border border-outline-variant/25">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto custom-scrollbar p-3">
          {query.trim().length >= 2 ? (
            loading ? (
              <p className="text-xs text-on-surface-variant px-3 py-6 text-center">
                Searching archive…
              </p>
            ) : errorMessage ? (
              <div className="px-3 py-6 text-center">
                <p className="text-sm font-semibold text-error">{errorMessage}</p>
              </div>
            ) : results.length === 0 ? (
              <div className="px-3 py-6 text-center">
                <p className="text-sm font-semibold text-on-surface">
                  No direct matches for &ldquo;{query.trim()}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo(fullSearchHref(query.trim()))}
                  className="mt-3 px-3.5 py-1.5 rounded-lg bg-primary/15 text-primary text-xs font-bold"
                >
                  {isAuthenticated ? "Open Full Search Page" : "Browse Watch"}
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {results.map((row) => (
                  <button
                    key={`${row.kind}-${row.id}`}
                    type="button"
                    onClick={() =>
                      navigateTo(
                        row.kind === "research" ? `/archive/${row.id}` : `/community/${row.id}`,
                      )
                    }
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-surface-container-high transition-colors flex items-start gap-3"
                  >
                    <span className="material-symbols-outlined text-primary text-lg mt-0.5">
                      {row.kind === "research" ? "description" : "forum"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-on-surface truncate">
                        {row.title}
                      </div>
                      <div className="text-xs text-on-surface-variant line-clamp-1 mt-0.5">
                        {row.excerpt}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface-container-low text-on-surface-variant">
                      {row.kind}
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : (
            <div>
              <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">
                Quick Jump
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                {visibleDestinations.map((dest) => (
                  <button
                    key={dest.href}
                    type="button"
                    onClick={() => navigateTo(dest.href)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-surface-container-high transition-colors text-left"
                  >
                    <span className="material-symbols-outlined text-primary text-lg">
                      {dest.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-on-surface">{quickDestinationLabels[dest.key].label}</div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {quickDestinationLabels[dest.key].hint}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
