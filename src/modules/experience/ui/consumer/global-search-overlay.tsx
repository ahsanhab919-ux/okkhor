"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type SearchResultRow = {
  id: string;
  kind: "research" | "thread";
  title: string;
  excerpt: string;
  tags?: string[];
  category?: string;
};

const QUICK_DESTINATIONS = [
  { label: "Master Archive", href: "/archive", icon: "auto_stories", hint: "Browse research monographs" },
  { label: "Scholars Directory", href: "/scholars", icon: "school", hint: "Explore verified researchers" },
  { label: "Learner Home", href: "/home", icon: "home", hint: "Personalized reading desk" },
  { label: "Community Hub", href: "/community", icon: "forum", hint: "Peer discussions & debates" },
  { label: "Journal Club Sessions", href: "/sessions", icon: "event", hint: "Live reading groups" },
  { label: "Saved Library", href: "/library", icon: "bookmark", hint: "Your bookmarked works" },
];

/**
 * Ported `okhor-new` Cmd/Ctrl+K global search overlay, backed by Okkhor's real `GET /api/search`
 * endpoint with instant keyboard navigation.
 */
export function GlobalSearchOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
      setResults([]);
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
      return;
    }

    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&limit=8`, {
          credentials: "include",
        });

        if (!response.ok || cancelled) {
          return;
        }

        const payload = (await response.json()) as { results?: SearchResultRow[] };
        if (!cancelled) {
          setResults(Array.isArray(payload.results) ? payload.results : []);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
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
  }, [open, query]);

  if (!open) {
    return null;
  }

  function navigateTo(href: string) {
    onClose();
    router.push(href);
  }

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
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onClose();
              } else if (event.key === "Enter" && query.trim()) {
                navigateTo(`/search?q=${encodeURIComponent(query.trim())}`);
              }
            }}
            placeholder="Search manuscripts, Bangla summaries, topics, or discussions…"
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
            ) : results.length === 0 ? (
              <div className="px-3 py-6 text-center">
                <p className="text-sm font-semibold text-on-surface">
                  No direct matches for &ldquo;{query.trim()}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo(`/search?q=${encodeURIComponent(query.trim())}`)}
                  className="mt-3 px-3.5 py-1.5 rounded-lg bg-primary/15 text-primary text-xs font-bold"
                >
                  Open Full Search Page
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
                {QUICK_DESTINATIONS.map((dest) => (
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
                      <div className="text-xs font-bold text-on-surface">{dest.label}</div>
                      <div className="text-[11px] text-on-surface-variant truncate">
                        {dest.hint}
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
