import Link from "next/link";
import React from "react";

import {
  DEFAULT_RECENT_COMMENTS,
  listDistinctCategories,
  listRecentReplies,
  listSavedThreads,
  listThreads,
  listViewerThreadSaves,
  listViewerThreadVotes,
} from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";

import { getCommunityViewer } from "../community-session";

export const dynamic = "force-dynamic";

/** The hub's orderings, in the Stitch tab order: Trending, Newest, Top. */
const SORT_OPTIONS = [
  { value: "trending", label: "Trending" },
  { value: "newest", label: "Newest" },
  { value: "top", label: "Top" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];

/** Narrows the `?sort=` query to a supported ordering, defaulting to the complete `newest` read. */
function parseSort(value: string | undefined): SortValue {
  return SORT_OPTIONS.find((option) => option.value === value)?.value ?? "newest";
}

/**
 * The empty message differs per ordering so an empty *leaderboard* is not mistaken for an empty
 * archive: `trending` only ranks the recent window (`community-ranking-slice.md` §13).
 */
const SORT_EMPTY_MESSAGE: Record<SortValue, string> = {
  trending: "No discussions are trending in the last 7 days.",
  newest: "No discussions yet. Start the first thread.",
  top: "No discussions yet. Start the first thread.",
};

/** The empty message for the caller's `?saved=1` view. */
const SAVED_EMPTY_MESSAGE = "You have not saved any discussions yet.";

/** The activity rail's preview of a reply, trimmed like the thread cards trim their excerpts. */
function commentExcerpt(body: string) {
  return body.length > 140 ? `${body.slice(0, 140).trimEnd()}…` : body;
}

/**
 * The community hub, aligned to the Stitch "Community Hub - Okkhor Desktop" screen. It keeps every
 * real field the thread model carries — category, author, age, excerpt, reply count, and now the
 * vote score — and maps the Stitch right rail onto data we actually hold: "Knowledge Domains" is the
 * live category index, "Recent Comments" is the newest persisted replies, and the contributor prompt
 * links to the existing scholar-verification flow. The Stitch "Archive Pulse" statistics have no
 * backing data and are therefore omitted rather than faked (`ADR-001`). The Stitch "Save" action is
 * backed by the thread-saves slice: each card carries a viewer-scoped save control, and `?saved=1`
 * filters the hub to the caller's own saved threads. The "Share Artifact" action still has no backing
 * record and stays out.
 */
export default async function CommunityPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; saved?: string }>;
}) {
  const { sort, saved } = await searchParams;
  const activeSort = parseSort(sort);
  const savedView = saved === "1";

  const [categories, recentReplies, viewer] = await Promise.all([
    listDistinctCategories(),
    listRecentReplies(DEFAULT_RECENT_COMMENTS),
    getCommunityViewer(),
  ]);

  // `?saved=1` reads the caller's own saves at the composition root, mirroring `?sort=`; the saved
  // list is visible-only and newest-saved-first (`thread-saves-slice.md` §6.2, §7, §8).
  const threads =
    savedView && viewer
      ? await listSavedThreads(viewer.actor)
      : (await listThreads({ limit: 20, sort: activeSort })).threads;

  // The composition root owns the identity join: the community module only ever returns author ids.
  const authorIds = Array.from(
    new Set([
      ...threads.map((thread) => thread.authorId),
      ...recentReplies.map((entry) => entry.reply.authorId),
    ]),
  );
  const profiles = await Promise.all(authorIds.map((id) => getPublicProfile(id)));
  const authors: Record<string, string> = {};

  for (const profile of profiles) {
    if (profile) {
      authors[profile.id] = profile.displayName;
    }
  }

  const threadIds = threads.map((thread) => thread.id);
  const viewerVotes = viewer ? await listViewerThreadVotes(viewer.actor, threadIds) : undefined;
  // The viewer-scoped save flag is seeded in one query for the whole list; a signed-out reader gets
  // an empty map, so each card's flag is derived as `false` (`thread-saves-slice.md` §5).
  const viewerSaves = viewer ? await listViewerThreadSaves(viewer.actor, threadIds) : {};

  return (
    <div className="hub">
      <section className="community-hero">
        <div>
          <h2 className="community-hero__title">Community Hub</h2>
          <p className="community-hero__lead">
            Connect with scholars, challenge ideas, and debate how research should be translated into living
            curriculum for South Asian learners.
          </p>
        </div>
        <Link className="button button--primary" href="/community/new">
          Start a Thread
        </Link>
      </section>

      <div className="hub-grid">
        <div className="hub-feed">
          <div className="hub-feed__head">
            <h3>{savedView ? "Saved Discussions" : "Popular Discussions"}</h3>
            <div className="hub-feed__tools">
              <span>
                {threads.length} {threads.length === 1 ? "thread" : "threads"}
              </span>
              {viewer ? (
                <nav aria-label="Saved discussions" className="hub-sorts">
                  <Link
                    aria-current={savedView ? "page" : undefined}
                    className={savedView ? "hub-sort hub-sort--active" : "hub-sort"}
                    href="/community?saved=1"
                  >
                    Saved
                  </Link>
                </nav>
              ) : null}
              <nav aria-label="Sort discussions" className="hub-sorts">
                {SORT_OPTIONS.map((option) => {
                  const href = option.value === "newest" ? "/community" : `/community?sort=${option.value}`;

                  return (
                    <Link
                      aria-current={activeSort === option.value ? "page" : undefined}
                      className={
                        activeSort === option.value ? "hub-sort hub-sort--active" : "hub-sort"
                      }
                      href={href}
                      key={option.value}
                    >
                      {option.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
          <ThreadList
            authors={authors}
            canSave={Boolean(viewer)}
            canVote={Boolean(viewer)}
            emptyMessage={savedView ? SAVED_EMPTY_MESSAGE : SORT_EMPTY_MESSAGE[activeSort]}
            savedView={savedView}
            threads={threads}
            viewerSaves={viewerSaves}
            viewerVotes={viewerVotes}
          />
        </div>

        <aside className="hub-rail">
          {recentReplies.length > 0 ? (
            <section className="hub-card">
              <p className="hub-card__eyebrow">Recent Comments</p>
              <ul className="activity-list">
                {recentReplies.map(({ reply, thread }) => (
                  <li className="activity-entry" key={reply.id}>
                    <span>
                      {authors[reply.authorId] ?? "A member"} in{" "}
                      <Link className="inline-link" href={`/community/${thread.id}`}>
                        {thread.title}
                      </Link>
                    </span>
                    <p>{commentExcerpt(reply.body)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {categories.length > 0 ? (
            <section className="hub-card">
              <p className="hub-card__eyebrow">Knowledge Domains</p>
              <div className="hub-tags">
                {categories.map((entry) => (
                  <Link
                    className="hub-tag"
                    href={`/categories/${encodeURIComponent(entry.category)}`}
                    key={entry.category}
                  >
                    {entry.category}
                    <span className="hub-tag__count">{entry.count}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section className="hub-card hub-card--cta">
            <p className="hub-card__eyebrow">Elite Contributor Program</p>
            <h3>Bring your research to the archive.</h3>
            <p>
              Verified scholars publish summaries, review submissions, and shape the curriculum that reaches
              learners across South Asia.
            </p>
            <Link className="button button--primary" href="/scholar-verify">
              Apply Now
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
