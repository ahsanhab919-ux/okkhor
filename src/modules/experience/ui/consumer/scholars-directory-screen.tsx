"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { ScholarAvatar } from "../scholar-os/scholar-avatar";

export type ScholarDirectoryCard = {
  id: string;
  displayName: string;
  initials: string;
  roles: string[];
  joinedAt: string;
  publishedCount: number;
  topics: string[];
};

/**
 * Ported `okhor-new` `ScholarsDirectoryScreen`, backed by real public-safe verified scholar
 * profiles (`listVerifiedScholars`) and their published monograph counts.
 */
export function ScholarsDirectoryScreen({ scholars }: { scholars: ScholarDirectoryCard[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTopic, setSelectedTopic] = useState("ALL");

  const allTopics = useMemo(() => {
    const unique = new Set<string>();
    for (const scholar of scholars) {
      for (const topic of scholar.topics) {
        unique.add(topic);
      }
    }
    return ["ALL", ...Array.from(unique).sort()];
  }, [scholars]);

  const filteredScholars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return scholars.filter((scholar) => {
      if (selectedTopic !== "ALL" && !scholar.topics.includes(selectedTopic)) {
        return false;
      }

      if (!q) {
        return true;
      }

      return (
        scholar.displayName.toLowerCase().includes(q) ||
        scholar.topics.some((topic) => topic.toLowerCase().includes(q)) ||
        scholar.roles.some((role) => role.toLowerCase().includes(q))
      );
    });
  }, [scholars, searchQuery, selectedTopic]);

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Verified Researchers & Editorial Fellows
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Scholars & Experts Directory
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Discover verified contributors authoring Bangla research comprehension guides across
            South Asia.
          </p>
        </div>

        <Link
          href="/scholar-verify"
          className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 self-start md:self-auto"
        >
          Apply as Scholar
        </Link>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-6">
        <div className="relative flex-1 max-w-lg">
          <span className="material-symbols-outlined text-lg text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="search"
            id="scholar-search"
            name="q"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search scholars by name or research discipline…"
            className="w-full bg-surface-container border border-outline-variant/25 rounded-xl pl-10 pr-4 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
          />
        </div>

        {allTopics.length > 1 && (
          <select
            id="scholar-topic-filter"
            name="topic"
            value={selectedTopic}
            onChange={(event) => setSelectedTopic(event.target.value)}
            aria-label="Filter by discipline"
            className="bg-surface-container border border-outline-variant/25 text-on-surface text-xs font-semibold rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-primary"
          >
            <option value="ALL">All Disciplines</option>
            {allTopics
              .filter((t) => t !== "ALL")
              .map((topic) => (
                <option key={topic} value={topic}>
                  #{topic}
                </option>
              ))}
          </select>
        )}
      </div>

      {filteredScholars.length === 0 ? (
        <section className="p-10 rounded-2xl bg-surface-container border border-outline-variant/20 text-center">
          <span className="material-symbols-outlined text-4xl text-primary mb-2">school</span>
          <h2 className="font-headline font-bold text-base text-on-surface">
            No verified scholars found
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            Verified scholars appear here once approved through the credentials review workflow.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredScholars.map((scholar) => (
            <article
              key={scholar.id}
              className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-all flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <ScholarAvatar name={scholar.displayName} initials={scholar.initials} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/u/${scholar.id}`}
                      className="font-headline font-bold text-base text-on-surface hover:text-primary truncate"
                    >
                      {scholar.displayName}
                    </Link>
                    <span
                      className="material-symbols-outlined material-symbols-filled text-primary text-base shrink-0"
                      title="Verified Scholar"
                    >
                      verified
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {scholar.roles.map((role) => (
                      <span
                        key={role}
                        className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold uppercase"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {scholar.topics.length > 0 ? (
                  scholar.topics.slice(0, 4).map((topic) => (
                    <span
                      key={topic}
                      className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-[11px] text-on-surface-variant"
                    >
                      #{topic}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-on-surface-variant">General Research Fellow</span>
                )}
              </div>

              <div className="pt-3 border-t border-outline-variant/15 flex items-center justify-between text-xs">
                <span className="text-on-surface-variant font-semibold">
                  {scholar.publishedCount} published monographs
                </span>
                <Link href={`/u/${scholar.id}`} className="font-bold text-primary hover:underline">
                  View Profile →
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
