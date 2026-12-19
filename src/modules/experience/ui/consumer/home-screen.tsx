"use client";

import Link from "next/link";

import { resolveResearchCover } from "./cover-art";
import type { ArchiveCardItem } from "./catalog-types";
import {
  HeroFrame,
  PosterCard,
  PrimaryAction,
  SecondaryAction,
  TitleRail,
} from "./primitives";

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
 * A resumable monograph for the Continue Watching rail: the archive card plus the viewer's own
 * account-backed resume position and the episode runtime when the linked episode reports one. The
 * runtime is absent for an episode with no recorded duration, so the rail shows the "Resume"
 * affordance rather than inventing a percentage.
 */
export type HomeResumeItem = ArchiveCardItem & {
  positionSeconds: number;
  durationSeconds?: number;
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
  continueWatching: string;
  continueWatchingAll: string;
  becauseYouWatched: string;
  resume: string;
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

/** The shared geometry every card takes inside a shelf's snap-scrolling track. */
const RAIL_CARD_CLASS = "w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]";

/**
 * Ported `okhor-new` `HomeScreen`: authenticated learner dashboard combining saved library items,
 * latest published research, upcoming Journal Club sessions, and trending discussions — rebuilt as
 * the immersive billboard plus rails the archive's design language uses elsewhere.
 */
export function ConsumerHomeScreen({
  viewerName,
  roles,
  savedItems,
  continueWatching,
  becauseYouWatched,
  latestItems,
  sessions,
  threads,
  labels,
}: {
  viewerName: string;
  roles: readonly string[];
  savedItems: ArchiveCardItem[];
  continueWatching: HomeResumeItem[];
  /**
   * The Netflix-style follow-up shelf to Continue Watching: the title the member most recently
   * watched, paired with the published items most similar to it (ranked by tag overlap, then
   * recency). `null` — the row is omitted — until the member has started a title that the
   * recommender can resolve, so a fresh account never sees an invented shelf.
   */
  becauseYouWatched?: { sourceTitle: string; items: ArchiveCardItem[] } | null;
  latestItems: ArchiveCardItem[];
  sessions: HomeSessionItem[];
  threads: HomeThreadItem[];
  labels: HomeLabels;
}) {
  const isScholar = roles.includes("scholar");
  const stats: Array<{ label: string; value: number; href: string }> = [
    { label: labels.statSaved, value: savedItems.length, href: "/library" },
    { label: labels.statArchive, value: latestItems.length, href: "/archive" },
    { label: labels.statSessions, value: sessions.length, href: "/sessions" },
  ];

  return (
    <div className="-mx-4 bg-gradient-to-b from-primary/[0.06] via-surface to-surface text-on-surface sm:-mx-6 lg:-mx-8">
      {/* Page hero — the desk's single `h1`, greeting the member by name. */}
      <div className="mx-auto w-full max-w-[1188px] px-6 pt-6 lg:px-12">
        <HeroFrame
          eyebrow={labels.deskEyebrow}
          title={labels.welcome.replace("{name}", viewerName)}
          lead={labels.deskLead}
          actions={
            <>
              <PrimaryAction href="/archive">{labels.exploreWatch}</PrimaryAction>
              <SecondaryAction href="/scholars">
                {labels.scholarsDirectory}
              </SecondaryAction>
              {isScholar && (
                <SecondaryAction href="/scholar-os">
                  {labels.openScholarOs}
                </SecondaryAction>
              )}
            </>
          }
        />
      </div>

      {/* Live desk figures, as the three-up band under the hero. */}
      <section className="border-b border-outline-variant/35 bg-surface-container-low">
        <div className="mx-auto grid w-full max-w-[1188px] grid-cols-3 gap-3 px-6 py-8 lg:px-12">
          {stats.map((stat) => (
            <Link
              key={stat.href}
              href={stat.href}
              className="rounded-2xl border border-outline-variant/35 bg-surface-container px-4 py-3 text-center transition-colors hover:border-primary/50"
            >
              <div className="font-headline text-2xl font-extrabold text-on-surface">
                {stat.value}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-on-surface-variant">
                {stat.label}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1400px] px-6 py-10 lg:px-12">
        {/* Saved Reading Shelf */}
        {savedItems.length > 0 && (
          <TitleRail
            title={labels.continueReading}
            titleHref="/library"
            titleHrefLabel={labels.viewAllSaved}
          >
            {savedItems.slice(0, 3).map((item) => (
              <PosterCard
                key={item.id}
                href={`/archive/${item.id}`}
                title={item.title}
                imageSrc={resolveResearchCover(item)}
                meta={item.authorName}
                className={RAIL_CARD_CLASS}
              />
            ))}
          </TitleRail>
        )}

        {/* Continue Watching Rail — the account-backed resume state, one card per unfinished title. */}
        {continueWatching.length > 0 && (
          <TitleRail
            title={labels.continueWatching}
            titleHref="/archive"
            titleHrefLabel={labels.continueWatchingAll}
          >
            {continueWatching.slice(0, 6).map((item) => {
              // A truthful percentage needs both the viewer's position and a real episode runtime;
              // without a runtime the card offers a plain "Resume" label instead.
              const progress =
                item.durationSeconds && item.durationSeconds > 0
                  ? Math.min(
                      100,
                      Math.max(0, Math.round((item.positionSeconds / item.durationSeconds) * 100)),
                    )
                  : undefined;

              return (
                <PosterCard
                  key={item.id}
                  href={`/archive/${item.id}`}
                  title={item.title}
                  imageSrc={resolveResearchCover(item)}
                  meta={item.authorName}
                  progress={progress}
                  fallbackLabel={labels.resume}
                  className={RAIL_CARD_CLASS}
                />
              );
            })}
          </TitleRail>
        )}

        {/* Because you watched X — the personalized follow-up to Continue Watching. Real data only:
            the source title is the member's most-recent watch, and the cards are the published items
            the recommender ranks as most similar to it. */}
        {becauseYouWatched && becauseYouWatched.items.length > 0 && (
          <TitleRail
            title={labels.becauseYouWatched.replace("{title}", becauseYouWatched.sourceTitle)}
          >
            {becauseYouWatched.items.slice(0, 6).map((item) => (
              <PosterCard
                key={item.id}
                href={`/archive/${item.id}`}
                title={item.title}
                imageSrc={resolveResearchCover(item)}
                meta={item.authorName}
                className={RAIL_CARD_CLASS}
              />
            ))}
          </TitleRail>
        )}

        {/* Latest research */}
        <TitleRail
          title={labels.latestTitle}
          titleHref="/archive"
          titleHrefLabel={labels.fullCatalog}
        >
          {latestItems.length === 0 ? (
            <p className="w-full rounded-2xl border border-outline-variant/35 bg-surface-container-low p-6 text-sm text-on-surface-variant">
              {labels.latestEmpty}
            </p>
          ) : (
            latestItems.slice(0, 8).map((item) => (
              <PosterCard
                key={item.id}
                href={`/archive/${item.id}`}
                title={item.title}
                imageSrc={resolveResearchCover(item)}
                meta={item.authorName}
                className={RAIL_CARD_CLASS}
              />
            ))
          )}
        </TitleRail>

        {/* Journal Club sessions */}
        <TitleRail
          title={labels.sessionsTitle}
          titleHref="/sessions"
          titleHrefLabel={labels.sessionsAll}
        >
          {sessions.length === 0 ? (
            <p className="w-full rounded-2xl border border-outline-variant/35 bg-surface-container-low p-6 text-sm text-on-surface-variant">
              {labels.sessionsEmpty}
            </p>
          ) : (
            sessions.slice(0, 4).map((session) => (
              <Link
                key={session.id}
                href={`/sessions/${session.id}`}
                className={`block rounded-2xl border border-outline-variant/35 bg-surface-container p-4 transition-colors hover:border-primary/50 ${RAIL_CARD_CLASS}`}
              >
                <div className="text-sm font-bold text-on-surface">{session.title}</div>
                <div className="mt-1 text-[11px] text-on-surface-variant">
                  {session.scheduledAt.slice(0, 10)} ·{" "}
                  {labels.going.replace("{count}", String(session.goingCount))}
                </div>
              </Link>
            ))
          )}
        </TitleRail>

        {/* Community picks */}
        <TitleRail
          title={labels.threadsTitle}
          titleHref="/community"
          titleHrefLabel={labels.threadsHub}
        >
          {threads.length === 0 ? (
            <p className="w-full rounded-2xl border border-outline-variant/35 bg-surface-container-low p-6 text-sm text-on-surface-variant">
              {labels.threadsEmpty}
            </p>
          ) : (
            threads.slice(0, 4).map((thread) => (
              <Link
                key={thread.id}
                href={`/community/${thread.id}`}
                className={`block rounded-2xl border border-outline-variant/35 bg-surface-container p-4 transition-colors hover:border-primary/50 ${RAIL_CARD_CLASS}`}
              >
                <div className="line-clamp-2 text-sm font-bold text-on-surface">
                  {thread.title}
                </div>
                <div className="mt-1 text-[11px] text-on-surface-variant">
                  {thread.category} ·{" "}
                  {labels.threadMeta
                    .replace("{replies}", String(thread.replyCount))
                    .replace("{votes}", String(thread.score))}
                </div>
              </Link>
            ))
          )}
        </TitleRail>
      </div>
    </div>
  );
}
