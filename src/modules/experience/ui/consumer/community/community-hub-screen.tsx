"use client";

import Link from "next/link";
import { useState } from "react";

import type {
  CommunityThreadSummary,
  ThreadVoteValue,
} from "@/src/modules/community/domain/community-types";

import { HeroFrame, PrimaryAction, SecondaryAction } from "../primitives";

/** The discussion-card copy, resolved server-side and passed as plain strings (`ADR-002`). */
export type CommunityHubCardLabels = {
  hidden: string;
  locked: string;
  postedBy: string;
  justNow: string;
  minutesAgo: string;
  hoursAgo: string;
  daysAgo: string;
  replyCountOne: string;
  replyCountOther: string;
  save: {
    save: string;
    saved: string;
    signIn: string;
    error: string;
  };
  vote: {
    upvote: string;
    downvote: string;
    signIn: string;
    error: string;
  };
};

/** The hub's localized chrome copy, resolved server-side. */
export type CommunityHubLabels = {
  eyebrow: string;
  heroTitle: string;
  heroLead: string;
  startThread: string;
  feedPopular: string;
  feedSaved: string;
  savedAria: string;
  sortAria: string;
  savedLink: string;
  threadCount: string;
  sortTrending: string;
  sortNewest: string;
  sortTop: string;
  emptyMessage: string;
  railRecentComments: string;
  railMember: string;
  railCommentIn: string;
  railKnowledgeDomains: string;
  ctaEyebrow: string;
  ctaTitle: string;
  ctaBody: string;
  applyNow: string;
};

/** One entry of the hub's activity rail, already reduced to plain strings by the page. */
export type CommunityHubReply = {
  id: string;
  authorName: string;
  threadId: string;
  threadTitle: string;
  excerpt: string;
};

/** One knowledge-domain chip of the hub's rail, from the live category index. */
export type CommunityHubCategory = {
  category: string;
  count: number;
};

type SortValue = "trending" | "newest" | "top";

function excerpt(body: string) {
  return body.length > 180 ? `${body.slice(0, 180).trimEnd()}…` : body;
}

/** Fills a `{count}`-tagged template, the client-side analogue of `t()`'s interpolation. */
function withCount(template: string, count: number) {
  return template.replace("{count}", String(count));
}

/**
 * A relative "4h ago"-style stamp, the way the hub cards read. Anything a week or older falls back
 * to its calendar date so a stale thread still shows a concrete time.
 */
function postedAgo(iso: string, labels: CommunityHubCardLabels) {
  const created = new Date(iso).getTime();

  if (Number.isNaN(created)) {
    return iso.slice(0, 10);
  }

  const minutes = Math.round((Date.now() - created) / 60000);

  if (minutes < 1) {
    return labels.justNow;
  }

  if (minutes < 60) {
    return withCount(labels.minutesAgo, minutes);
  }

  const hours = Math.round(minutes / 60);

  if (hours < 24) {
    return withCount(labels.hoursAgo, hours);
  }

  const days = Math.round(hours / 24);

  return days < 7 ? withCount(labels.daysAgo, days) : iso.slice(0, 10);
}

/**
 * The member vote island, ported to `okhor-new` chrome. It posts the member's intended final state
 * to `/api/community/threads/[id]/vote` and applies the server's recomputed score, so the number on
 * screen always reflects what was persisted (`community-ranking-slice.md` §5, §9). Clicking the
 * arrow the member already holds clears their vote. A guest sees the score plus a sign-in link
 * rather than two silently disabled arrows (the single-door gate).
 */
function ThreadVote({
  threadId,
  initialScore,
  initialVote,
  canVote,
  labels,
}: {
  threadId: string;
  initialScore: number;
  initialVote: ThreadVoteValue | 0;
  canVote: boolean;
  labels: CommunityHubCardLabels["vote"];
}) {
  const [score, setScore] = useState(initialScore);
  const [myVote, setMyVote] = useState<ThreadVoteValue | 0>(initialVote);
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!canVote) {
    return (
      <div className="flex flex-col items-center gap-1 shrink-0">
        <strong className="text-sm font-bold text-on-surface">{score}</strong>
        <Link
          className="inline-flex flex-col items-center gap-0.5 text-[10px] font-bold text-primary hover:underline text-center"
          href={`/auth?next=${encodeURIComponent("/community")}`}
        >
          <span className="material-symbols-outlined text-base">how_to_vote</span>
          {labels.signIn}
        </Link>
      </div>
    );
  }

  async function castVote(direction: ThreadVoteValue) {
    if (busy || !canVote) {
      return;
    }

    const value: ThreadVoteValue | 0 = myVote === direction ? 0 : direction;

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/community/threads/${threadId}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ value }),
      });

      const payload = (await response.json().catch(() => undefined)) as
        | { vote?: { score?: number; myVote?: ThreadVoteValue | 0 }; error?: { message?: string } }
        | undefined;

      if (!response.ok) {
        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      if (payload?.vote) {
        setScore(payload.vote.score ?? score);
        setMyVote(payload.vote.myVote ?? value);
      }
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-0.5 shrink-0">
      <button
        aria-label={labels.upvote}
        aria-pressed={myVote === 1}
        className={`p-1 rounded-lg transition-colors ${
          myVote === 1
            ? "text-primary bg-primary/15"
            : "text-on-surface-variant hover:bg-surface-container-high"
        }`}
        disabled={!canVote || busy}
        onClick={() => void castVote(1)}
        type="button"
      >
        <span className="material-symbols-outlined text-lg">arrow_upward</span>
      </button>
      <strong className="text-sm font-bold text-on-surface">{score}</strong>
      <button
        aria-label={labels.downvote}
        aria-pressed={myVote === -1}
        className={`p-1 rounded-lg transition-colors ${
          myVote === -1
            ? "text-error bg-error/15"
            : "text-on-surface-variant hover:bg-surface-container-high"
        }`}
        disabled={!canVote || busy}
        onClick={() => void castVote(-1)}
        type="button"
      >
        <span className="material-symbols-outlined text-lg">arrow_downward</span>
      </button>
      {errorMessage ? (
        <span className="text-[10px] text-error text-center" role="status">
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The member save island, ported to `okhor-new` chrome. It owns the thread's saved state as one
 * boolean, posts the member's intended final state to `/api/community/threads/[id]/save`, and
 * applies the server's returned `saved`, so the control always reflects what was persisted
 * (`thread-saves-slice.md` §5, §8). On the saved view it refreshes the list so an unsaved card drops
 * out.
 */
function ThreadSave({
  threadId,
  initialSaved,
  canSave,
  refreshOnChange,
  labels,
}: {
  threadId: string;
  initialSaved: boolean;
  canSave: boolean;
  refreshOnChange: boolean;
  labels: CommunityHubCardLabels["save"];
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  if (!canSave) {
    return (
      <Link
        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
        href={`/auth?next=${encodeURIComponent("/community")}`}
      >
        <span className="material-symbols-outlined text-base">bookmark_add</span>
        {labels.signIn}
      </Link>
    );
  }

  async function toggleSave() {
    if (busy) {
      return;
    }

    const next = !saved;

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/community/threads/${threadId}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ saved: next }),
      });

      const payload = (await response.json().catch(() => undefined)) as
        | { save?: { saved?: boolean }; error?: { message?: string } }
        | undefined;

      if (!response.ok) {
        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      setSaved(payload?.save?.saved ?? next);

      if (refreshOnChange) {
        window.location.assign("/community?saved=1");
      }
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      aria-label={saved ? labels.saved : labels.save}
      aria-pressed={saved}
      className={`inline-flex items-center gap-1.5 text-[11px] font-bold transition-colors disabled:opacity-60 ${
        saved ? "text-primary" : "text-on-surface-variant hover:text-primary"
      }`}
      disabled={busy}
      onClick={() => void toggleSave()}
      type="button"
    >
      <span className="material-symbols-outlined text-base">
        {saved ? "bookmark" : "bookmark_border"}
      </span>
      {saved ? labels.saved : labels.save}
      {errorMessage ? (
        <span className="text-[10px] text-error" role="status">
          {errorMessage}
        </span>
      ) : null}
    </button>
  );
}

/** One discussion card: the vote column, the category pill/byline, the title link, and the actions. */
function ThreadCard({
  thread,
  author,
  vote,
  saved,
  showVotes,
  showSave,
  canVote,
  canSave,
  savedView,
  labels,
}: {
  thread: CommunityThreadSummary;
  author?: string;
  vote: ThreadVoteValue | 0;
  saved: boolean;
  showVotes: boolean;
  showSave: boolean;
  canVote: boolean;
  canSave: boolean;
  savedView: boolean;
  labels: CommunityHubCardLabels;
}) {
  return (
    <article className="p-4 sm:p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex gap-4">
      {showVotes ? (
        <ThreadVote
          canVote={canVote}
          initialScore={thread.score}
          initialVote={vote}
          labels={labels.vote}
          threadId={thread.id}
        />
      ) : null}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Link
              className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wide"
              href={`/categories/${encodeURIComponent(thread.category)}`}
            >
              {thread.category}
            </Link>
            {thread.moderationState === "hidden" ? (
              <span className="px-2 py-0.5 rounded bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
                {labels.hidden}
              </span>
            ) : null}
            {thread.locked ? (
              <span className="px-2 py-0.5 rounded bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
                {labels.locked}
              </span>
            ) : null}
          </div>
          <span className="text-xs text-outline shrink-0">{postedAgo(thread.createdAt, labels)}</span>
        </div>
        {author ? (
          <p className="mt-1 text-xs text-on-surface-variant truncate">
            {labels.postedBy} <strong className="text-on-surface">{author}</strong>
          </p>
        ) : null}

        <h3 className="font-headline font-bold text-[15px] leading-snug sm:text-base text-on-surface mt-2">
          <Link className="hover:text-primary transition-colors" href={`/community/${thread.id}`}>
            {thread.title}
          </Link>
        </h3>
        <p className="text-sm leading-relaxed text-on-surface-variant mt-1.5 line-clamp-2 sm:text-xs">
          {excerpt(thread.body)}
        </p>

        <div className="flex flex-wrap items-center gap-4 mt-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant">
            <span className="material-symbols-outlined text-base">forum</span>
            {withCount(
              thread.replyCount === 1 ? labels.replyCountOne : labels.replyCountOther,
              thread.replyCount,
            )}
          </span>
          {showSave ? (
            <ThreadSave
              canSave={canSave}
              initialSaved={saved}
              labels={labels.save}
              refreshOnChange={savedView}
              threadId={thread.id}
            />
          ) : null}
        </div>
      </div>
    </article>
  );
}

/**
 * The `okhor-new` Community Hub. The shell supplies the header, sidebar, and mobile nav; this screen
 * owns the hero, the sort/saved nav, the discussion feed, and the activity rail. Every write (vote,
 * save) posts to the unchanged community endpoints; the page still owns the server reads for
 * `?sort=` / `?saved=1` and the identity join.
 */
export function CommunityHubScreen({
  threads,
  authors,
  viewerVotes,
  viewerSaves,
  categories,
  recentReplies,
  canVote,
  canSave,
  savedView,
  activeSort,
  labels,
  cardLabels,
}: {
  threads: CommunityThreadSummary[];
  authors: Record<string, string>;
  viewerVotes?: Record<string, ThreadVoteValue>;
  viewerSaves?: Record<string, boolean>;
  categories: CommunityHubCategory[];
  recentReplies: CommunityHubReply[];
  canVote: boolean;
  canSave: boolean;
  savedView: boolean;
  activeSort: SortValue;
  labels: CommunityHubLabels;
  cardLabels: CommunityHubCardLabels;
}) {
  const showVotes = viewerVotes !== undefined;
  const showSave = viewerSaves !== undefined;

  const sorts: { value: SortValue; label: string }[] = [
    { value: "trending", label: labels.sortTrending },
    { value: "newest", label: labels.sortNewest },
    { value: "top", label: labels.sortTop },
  ];

  const sortClass = (active: boolean) =>
    `inline-flex min-h-11 items-center px-3.5 py-2 rounded-full text-[13px] font-bold transition-colors sm:text-xs ${
      active
        ? "bg-primary text-on-primary"
        : "bg-surface-container text-on-surface-variant border border-outline-variant/35 hover:border-outline"
    }`;

  return (
    <div className="space-y-6">
      <HeroFrame
        eyebrow={labels.eyebrow}
        lead={labels.heroLead}
        title={labels.heroTitle}
        actions={
          <PrimaryAction href="/community/new" className="w-full min-h-11 sm:w-auto">
            {labels.startThread}
          </PrimaryAction>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline text-lg font-extrabold text-on-surface">
              {savedView ? labels.feedSaved : labels.feedPopular}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-on-surface-variant">{labels.threadCount}</span>
              {canSave ? (
                <nav aria-label={labels.savedAria}>
                  <Link
                    aria-current={savedView ? "page" : undefined}
                    className={sortClass(savedView)}
                    href="/community?saved=1"
                  >
                    {labels.savedLink}
                  </Link>
                </nav>
              ) : null}
              <nav aria-label={labels.sortAria} className="flex flex-wrap items-center gap-1.5">
                {sorts.map((option) => {
                  const href =
                    option.value === "newest" ? "/community" : `/community?sort=${option.value}`;

                  return (
                    <Link
                      aria-current={activeSort === option.value ? "page" : undefined}
                      className={sortClass(activeSort === option.value)}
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

          {threads.length === 0 ? (
            <p className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant text-center">
              {labels.emptyMessage}
            </p>
          ) : (
            <div className="space-y-3">
              {threads.map((thread) => (
                <ThreadCard
                  author={authors[thread.authorId]}
                  canSave={canSave}
                  canVote={canVote}
                  key={thread.id}
                  labels={cardLabels}
                  saved={viewerSaves?.[thread.id] ?? false}
                  savedView={savedView}
                  showSave={showSave}
                  showVotes={showVotes}
                  thread={thread}
                  vote={viewerVotes?.[thread.id] ?? 0}
                />
              ))}
            </div>
          )}
        </div>

        <aside className="xl:col-span-4 space-y-4">
          {recentReplies.length > 0 ? (
            <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
              <p className="text-[11px] font-bold uppercase tracking-widest text-outline mb-3">
                {labels.railRecentComments}
              </p>
              <ul className="space-y-3">
                {recentReplies.map((entry) => (
                  <li key={entry.id} className="text-xs text-on-surface-variant leading-relaxed">
                    <span>
                      <strong className="text-on-surface">{entry.authorName}</strong>{" "}
                      {labels.railCommentIn}{" "}
                      <Link className="text-primary hover:underline" href={`/community/${entry.threadId}`}>
                        {entry.threadTitle}
                      </Link>
                    </span>
                    <p className="mt-0.5 line-clamp-2">{entry.excerpt}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {categories.length > 0 ? (
            <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
              <p className="text-[11px] font-bold uppercase tracking-widest text-outline mb-3">
                {labels.railKnowledgeDomains}
              </p>
              <div className="flex flex-wrap gap-2">
                {categories.map((entry) => (
                  <Link
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-[11px] text-on-surface-variant hover:border-primary border border-transparent transition-colors"
                    href={`/categories/${encodeURIComponent(entry.category)}`}
                    key={entry.category}
                  >
                    {entry.category}
                    <span className="text-outline">{entry.count}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section className="p-5 rounded-2xl bg-gradient-to-br from-primary/10 to-tertiary/10 border border-primary/25">
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              {labels.ctaEyebrow}
            </p>
            <h3 className="font-headline font-bold text-base text-on-surface mt-1.5">
              {labels.ctaTitle}
            </h3>
            <p className="text-xs text-on-surface-variant mt-1.5">{labels.ctaBody}</p>
            <SecondaryAction href="/scholar-verify" className="mt-4">
              {labels.applyNow}
            </SecondaryAction>
          </section>
        </aside>
      </div>
    </div>
  );
}
