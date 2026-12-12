"use client";

import Image from "next/image";
import Link from "next/link";

import { resolveResearchCover } from "./cover-art";
import type { ArchiveCardItem } from "./catalog-types";

export type HomeSessionItem = {
  id: string;
  title: string;
  scheduledAt: string;
  goingCount: number;
};

export type HomeThreadItem = {
  id: string;
  title: string;
  category: string;
  replyCount: number;
  score: number;
};

/**
 * The learner-desk copy, resolved to plain strings by the server page (`ADR-002`). `welcome`,
 * `going` and `threadMeta` keep their `{…}` placeholders: the values are per-viewer or per-item, so
 * the island interpolates them locally, as the other consumer islands do.
 */
export type HomeLabels = {
  deskEyebrow: string;
  welcome: string;
  deskLead: string;
  exploreWatch: string;
  scholarsDirectory: string;
  openScholarOs: string;
  adminConsole: string;
  statSaved: string;
  statArchive: string;
  statSessions: string;
  continueReading: string;
  viewAllSaved: string;
  latestTitle: string;
  fullCatalog: string;
  latestEmpty: string;
  sessionsTitle: string;
  sessionsAll: string;
  sessionsEmpty: string;
  going: string;
  threadsTitle: string;
  threadsHub: string;
  threadsEmpty: string;
  threadMeta: string;
};

/**
 * Ported `okhor-new` `HomeScreen`: authenticated learner dashboard combining saved library items,
 * latest published research, upcoming Journal Club sessions, and trending discussions.
 */
export function ConsumerHomeScreen({
  viewerName,
  roles,
  savedItems,
  latestItems,
  sessions,
  threads,
  labels,
}: {
  viewerName: string;
  roles: readonly string[];
  savedItems: ArchiveCardItem[];
  latestItems: ArchiveCardItem[];
  sessions: HomeSessionItem[];
  threads: HomeThreadItem[];
  labels: HomeLabels;
}) {
  const isScholar = roles.includes("scholar") || roles.includes("admin");
  const isAdmin = roles.includes("admin");

  return (
    <>
      {/* Welcome Hero */}
      <section className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25 mb-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            {labels.deskEyebrow}
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1">
            {labels.welcome.replace("{name}", viewerName)}
          </h1>
          <p className="text-sm text-on-surface-variant mt-2">{labels.deskLead}</p>
          <div className="flex flex-wrap items-center gap-2.5 mt-5">
            <Link
              href="/archive"
              className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
            >
              {labels.exploreWatch}
            </Link>
            <Link
              href="/scholars"
              className="px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
            >
              {labels.scholarsDirectory}
            </Link>
            {isScholar && (
              <Link
                href="/scholar-os"
                className="px-4 py-2.5 rounded-xl bg-primary/15 text-primary text-xs font-bold"
              >
                {labels.openScholarOs}
              </Link>
            )}
            {isAdmin && (
              <Link
                href="/admin-console"
                className="px-4 py-2.5 rounded-xl bg-tertiary/15 text-tertiary text-xs font-bold"
              >
                {labels.adminConsole}
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 shrink-0">
          {[
            { label: labels.statSaved, value: savedItems.length, href: "/library" },
            { label: labels.statArchive, value: latestItems.length, href: "/archive" },
            { label: labels.statSessions, value: sessions.length, href: "/sessions" },
          ].map((stat) => (
            <Link
              key={stat.href}
              href={stat.href}
              className="px-4 py-3 rounded-2xl bg-surface-container-low border border-outline-variant/20 text-center hover:border-primary/40 transition-colors"
            >
              <div className="font-headline text-2xl font-extrabold text-on-surface">
                {stat.value}
              </div>
              <div className="text-[11px] font-semibold text-on-surface-variant mt-0.5">
                {stat.label}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Saved Reading Shelf */}
      {savedItems.length > 0 && (
        <section className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-headline text-lg font-extrabold text-on-surface">
              {labels.continueReading}
            </h2>
            <Link href="/library" className="text-xs font-bold text-primary hover:underline">
              {labels.viewAllSaved}
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {savedItems.slice(0, 3).map((item) => (
              <Link
                key={item.id}
                href={`/archive/${item.id}`}
                className="p-4 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex items-center gap-4"
              >
                <Image
                  src={resolveResearchCover(item)}
                  alt={item.title}
                  width={64}
                  height={64}
                  className="h-16 w-16 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-headline font-bold text-sm text-on-surface line-clamp-2">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-on-surface-variant mt-1">{item.authorName}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Main Split: Latest Research (8 cols) + Sessions & Community (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-headline text-lg font-extrabold text-on-surface">
              {labels.latestTitle}
            </h2>
            <Link href="/archive" className="text-xs font-bold text-primary hover:underline">
              {labels.fullCatalog}
            </Link>
          </div>

          {latestItems.length === 0 ? (
            <div className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant">
              {labels.latestEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {latestItems.slice(0, 6).map((item, index) => (
                <Link
                  key={item.id}
                  href={`/archive/${item.id}`}
                  className="group rounded-2xl bg-surface-container border border-outline-variant/20 overflow-hidden hover:border-primary/40 transition-all flex flex-col"
                >
                  <div className="relative h-36 overflow-hidden bg-surface-container-low">
                    <Image
                      src={resolveResearchCover(item)}
                      alt={item.title}
                      fill
                      // The first grid row sits above the fold, so its covers are the page's
                      // Largest Contentful Paint; mark them `priority` so they are not lazy-loaded.
                      priority={index < 2}
                      sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <div className="font-headline font-bold text-sm text-on-surface group-hover:text-primary line-clamp-2">
                        {item.title}
                      </div>
                      <p className="text-xs text-on-surface-variant mt-1.5 line-clamp-2">
                        {item.summaryBn || item.abstract}
                      </p>
                    </div>
                    <div className="text-[11px] text-on-surface-variant pt-2 border-t border-outline-variant/15">
                      {item.authorName} · {item.publishedAt.slice(0, 10)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside className="xl:col-span-4 space-y-6">
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-headline font-bold text-sm text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-lg">event</span>
                {labels.sessionsTitle}
              </h2>
              <Link href="/sessions" className="text-xs font-bold text-primary hover:underline">
                {labels.sessionsAll}
              </Link>
            </div>
            {sessions.length === 0 ? (
              <p className="text-xs text-on-surface-variant">{labels.sessionsEmpty}</p>
            ) : (
              <div className="space-y-2.5">
                {sessions.slice(0, 4).map((session) => (
                  <Link
                    key={session.id}
                    href={`/sessions/${session.id}`}
                    className="block p-3 rounded-xl bg-surface-container-low border border-outline-variant/15 hover:border-primary/40 transition-colors"
                  >
                    <div className="text-xs font-bold text-on-surface">{session.title}</div>
                    <div className="text-[11px] text-on-surface-variant mt-1">
                      {session.scheduledAt.slice(0, 10)} ·{" "}
                      {labels.going.replace("{count}", String(session.goingCount))}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-headline font-bold text-sm text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-tertiary text-lg">forum</span>
                {labels.threadsTitle}
              </h2>
              <Link href="/community" className="text-xs font-bold text-primary hover:underline">
                {labels.threadsHub}
              </Link>
            </div>
            {threads.length === 0 ? (
              <p className="text-xs text-on-surface-variant">{labels.threadsEmpty}</p>
            ) : (
              <div className="space-y-2.5">
                {threads.slice(0, 4).map((thread) => (
                  <Link
                    key={thread.id}
                    href={`/community/${thread.id}`}
                    className="block p-3 rounded-xl bg-surface-container-low border border-outline-variant/15 hover:border-primary/40 transition-colors"
                  >
                    <div className="text-xs font-bold text-on-surface line-clamp-2">
                      {thread.title}
                    </div>
                    <div className="text-[11px] text-on-surface-variant mt-1">
                      {thread.category} ·{" "}
                      {labels.threadMeta
                        .replace("{replies}", String(thread.replyCount))
                        .replace("{votes}", String(thread.score))}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
