import {
  DEFAULT_RECENT_COMMENTS,
  listDistinctCategories,
  listRecentReplies,
  listSavedThreads,
  listThreads,
  listViewerThreadSaves,
  listViewerThreadVotes,
} from "@/src/modules/community/application/community-service";
import {
  CommunityHubScreen,
  type CommunityHubCardLabels,
  type CommunityHubCategory,
  type CommunityHubLabels,
  type CommunityHubReply,
} from "@/src/modules/experience/ui/consumer/community/community-hub-screen";
import { t, type Locale, type MessageKey } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";

import { getCommunityViewer } from "../../../community-session";
import { getLocaleFromParams } from "../../../i18n";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Community Hub · Okkhor",
  description: "Discuss research, curriculum, and scholarly practice with the Okkhor community.",
};

/** The hub's orderings, in the same tab order as the sort nav: Trending, Newest, Top. */
const SORT_OPTIONS = [
  { value: "trending", labelKey: "community.sort.trending" },
  { value: "newest", labelKey: "community.sort.newest" },
  { value: "top", labelKey: "community.sort.top" },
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
const SORT_EMPTY_MESSAGE: Record<SortValue, MessageKey> = {
  trending: "community.list.emptyTrending",
  newest: "community.list.empty",
  top: "community.list.empty",
};

/** Resolves the discussion-card copy the hub threads into its cards and save/vote islands. */
function buildCardLabels(locale: Locale): CommunityHubCardLabels {
  return {
    hidden: t(locale, "community.card.hidden"),
    locked: t(locale, "community.card.locked"),
    postedBy: t(locale, "community.card.postedBy"),
    justNow: t(locale, "community.card.justNow"),
    minutesAgo: t(locale, "community.card.minutesAgo"),
    hoursAgo: t(locale, "community.card.hoursAgo"),
    daysAgo: t(locale, "community.card.daysAgo"),
    replyCountOne: t(locale, "community.count.replyOne"),
    replyCountOther: t(locale, "community.count.replyOther"),
    save: {
      save: t(locale, "community.save.save"),
      saved: t(locale, "community.save.saved"),
      signIn: t(locale, "community.save.signIn"),
      error: t(locale, "community.save.error"),
    },
    vote: {
      upvote: t(locale, "community.vote.upvote"),
      downvote: t(locale, "community.vote.downvote"),
      signIn: t(locale, "community.vote.signIn"),
      error: t(locale, "community.vote.error"),
    },
  };
}

/** Resolves the hub chrome copy (hero, feed head, sort nav, rail) for the active locale. */
function buildHubLabels(
  locale: Locale,
  { savedView, activeSort, threadCount }: { savedView: boolean; activeSort: SortValue; threadCount: number },
): CommunityHubLabels {
  return {
    eyebrow: t(locale, "community.hero.eyebrow"),
    heroTitle: t(locale, "community.hero.title"),
    heroLead: t(locale, "community.hero.lead"),
    startThread: t(locale, "community.hero.startThread"),
    feedPopular: t(locale, "community.feed.popular"),
    feedSaved: t(locale, "community.feed.saved"),
    savedAria: t(locale, "community.feed.savedAria"),
    sortAria: t(locale, "community.feed.sortAria"),
    savedLink: t(locale, "community.feed.savedLink"),
    threadCount: t(
      locale,
      threadCount === 1 ? "community.count.threadOne" : "community.count.threadOther",
      { count: threadCount },
    ),
    sortTrending: t(locale, "community.sort.trending"),
    sortNewest: t(locale, "community.sort.newest"),
    sortTop: t(locale, "community.sort.top"),
    emptyMessage: t(
      locale,
      savedView ? "community.list.emptySaved" : SORT_EMPTY_MESSAGE[activeSort],
    ),
    railRecentComments: t(locale, "community.rail.recentComments"),
    railMember: t(locale, "community.rail.aMember"),
    railCommentIn: t(locale, "community.rail.commentIn"),
    railKnowledgeDomains: t(locale, "community.rail.knowledgeDomains"),
    ctaEyebrow: t(locale, "community.rail.ctaEyebrow"),
    ctaTitle: t(locale, "community.rail.ctaTitle"),
    ctaBody: t(locale, "community.rail.ctaBody"),
    applyNow: t(locale, "community.rail.applyNow"),
  };
}

/** The activity rail's preview of a reply, trimmed like the thread cards trim their excerpts. */
function commentExcerpt(body: string) {
  return body.length > 140 ? `${body.slice(0, 140).trimEnd()}…` : body;
}

/**
 * The community hub, in the `okhor-new` consumer shell. It keeps every real field the thread model
 * carries — category, author, age, excerpt, reply count, and the vote score — and maps the right rail
 * onto data we actually hold: "Knowledge Domains" is the live category index and "Recent Comments" is
 * the newest persisted replies. `?sort=` and `?saved=1` are owned here at the composition root, and
 * the identity join (author ids → display names) lives here too, since it crosses modules (`ADR-001`).
 * Every island receives plain strings only, resolved server-side (`ADR-002`).
 */
export default async function CommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ sort?: string; saved?: string }>;
}) {
  const { sort, saved } = await searchParams;
  const activeSort = parseSort(sort);
  const savedView = saved === "1";
  const locale = await getLocaleFromParams(params);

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

  const railReplies: CommunityHubReply[] = recentReplies.map(({ reply, thread }) => ({
    id: reply.id,
    authorName: authors[reply.authorId] ?? t(locale, "community.rail.aMember"),
    threadId: thread.id,
    threadTitle: thread.title,
    excerpt: commentExcerpt(reply.body),
  }));

  const railCategories: CommunityHubCategory[] = categories.map((entry) => ({
    category: entry.category,
    count: entry.count,
  }));

  return (
    <ConsumerShellServer locale={locale}>
      <CommunityHubScreen
        activeSort={activeSort}
        authors={authors}
        canSave={Boolean(viewer)}
        canVote={Boolean(viewer)}
        cardLabels={buildCardLabels(locale)}
        categories={railCategories}
        labels={buildHubLabels(locale, { savedView, activeSort, threadCount: threads.length })}
        recentReplies={railReplies}
        savedView={savedView}
        threads={threads}
        viewerSaves={viewerSaves}
        viewerVotes={viewerVotes}
      />
    </ConsumerShellServer>
  );
}
