import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listThreads } from "@/src/modules/community/application/community-service";
import {
  getPublishedItemsByIds,
  getRecommendationsForItem,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import { t } from "@/src/modules/experience/i18n";
import { buildHomeLabels } from "@/src/modules/experience/localize";
import type { ArchiveCardItem } from "@/src/modules/experience/ui/consumer/catalog-types";
import {
  ConsumerHomeScreen,
  type HomeResumeItem,
  type HomeSessionItem,
  type HomeThreadItem,
} from "@/src/modules/experience/ui/consumer/home-screen";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { listSessions } from "@/src/modules/sessions/application/session-service";
import { listResumableWatchProgress } from "@/src/modules/watch-progress/application/watch-progress-service";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

/** The Continue Watching rail shows at most this many resumable titles. */
const CONTINUE_WATCHING_LIMIT = 6;

/** The personalized "Because you watched X" shelf shows at most this many similar titles. */
const RECOMMENDATION_LIMIT = 6;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/home",
    title: t(locale, "marketing.desk.metaTitle"),
    description: t(locale, "marketing.desk.metaDescription"),
  });
}

export default async function HomeScreenPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fhome");
  }

  const watchActor = { id: viewer.user.id, roles: viewer.user.roles };

  const [publishedPage, savedRows, sessions, threadPage, resumeRows] = await Promise.all([
    listPublishedItems({ limit: 30 }),
    listSavedItems(watchActor, { limit: 20 }),
    listSessions({ limit: 10 }),
    listThreads({ limit: 8, sort: "trending" }),
    listResumableWatchProgress(watchActor, { limit: CONTINUE_WATCHING_LIMIT }),
  ]);
  const published = publishedPage.items;
  const publishedIds = new Set(published.map((item) => item.id));

  // The resume rows carry only an episode id, so each is hydrated to the episode (for its linked
  // research item and its runtime), then deduped by research item while keeping the service's
  // newest-watched-first order.
  const resumeEpisodes = await Promise.all(
    resumeRows.map(async (row) => {
      try {
        return { row, episode: await getPublishedEpisode(row.episodeId) };
      } catch {
        // An episode that is no longer published has nothing to resume; drop its card.
        return undefined;
      }
    }),
  );

  const seenResumeItemIds = new Set<string>();
  const resumeRefs: { itemId: string; positionSeconds: number; durationSeconds?: number }[] = [];

  for (const entry of resumeEpisodes) {
    if (!entry || seenResumeItemIds.has(entry.episode.researchItemId)) {
      continue;
    }

    seenResumeItemIds.add(entry.episode.researchItemId);
    resumeRefs.push({
      itemId: entry.episode.researchItemId,
      positionSeconds: entry.row.positionSeconds,
      durationSeconds: entry.episode.durationSeconds,
    });

    if (resumeRefs.length >= CONTINUE_WATCHING_LIMIT) {
      break;
    }
  }

  // The personalized "Because you watched X" shelf. Its source is the member's most recently watched
  // research item and its cards are the published items the recommender ranks as most similar to it.
  // Real signal only: with no watch history there is no source, so the shelf is omitted entirely.
  const recentItemId = resumeRefs[0]?.itemId;
  const recommendationItems = recentItemId
    ? await getRecommendationsForItem(recentItemId, { limit: RECOMMENDATION_LIMIT })
    : [];

  const missingIds = Array.from(
    new Set([...savedRows.map((row) => row.itemId), ...resumeRefs.map((ref) => ref.itemId)]),
  ).filter((id) => !publishedIds.has(id));
  const extraPublished = missingIds.length > 0 ? await getPublishedItemsByIds(missingIds) : [];

  const allHydrated = [...published, ...extraPublished, ...recommendationItems];
  const authorIds = allHydrated
    .map((item) => item.authorId)
    .filter((id): id is string => Boolean(id));
  const profiles = authorIds.length > 0 ? await getUserProfilesByIds(authorIds) : [];
  const authorMap = new Map(profiles.map((p) => [p.id, p.displayName]));

  const toCard = (item: (typeof allHydrated)[number]): ArchiveCardItem => ({
    id: item.id,
    title: item.title,
    abstract: item.abstract,
    summaryBn: item.summaryBn,
    tags: item.tags,
    sourceLanguage: item.sourceLanguage,
    authorId: item.authorId,
    authorName: (item.authorId && authorMap.get(item.authorId)) || "Okkhor Editorial Fellow",
    publishedAt: item.publishedAt ?? item.createdAt,
    sourceUrl: item.sourceUrl,
  });

  const latestItems: ArchiveCardItem[] = published.map(toCard);
  const byId = new Map(allHydrated.map((item) => [item.id, toCard(item)]));
  const savedItems = savedRows
    .map((row) => byId.get(row.itemId))
    .filter((item): item is ArchiveCardItem => Boolean(item));
  const continueWatching: HomeResumeItem[] = resumeRefs.flatMap((ref): HomeResumeItem[] => {
    const card = byId.get(ref.itemId);

    return card
      ? [{ ...card, positionSeconds: ref.positionSeconds, durationSeconds: ref.durationSeconds }]
      : [];
  });

  // The shelf's source title must resolve to a published card; if it no longer does, drop the shelf
  // rather than show a dangling heading. Titles already on the Continue Watching rail are removed so
  // the two shelves never repeat the same card.
  const resumeItemIds = new Set(continueWatching.map((item) => item.id));
  const watchedSource = recentItemId ? byId.get(recentItemId) : undefined;
  const becauseYouWatched = watchedSource
    ? {
        sourceTitle: watchedSource.title,
        items: recommendationItems.map(toCard).filter((item) => !resumeItemIds.has(item.id)),
      }
    : null;

  const sessionRows: HomeSessionItem[] = sessions.map((session) => ({
    id: session.id,
    title: session.title,
    scheduledAt: session.scheduledAt,
    goingCount: session.goingCount,
  }));

  const threadRows: HomeThreadItem[] = threadPage.threads.map((thread) => ({
    id: thread.id,
    title: thread.title,
    category: thread.category,
    replyCount: thread.replyCount,
    score: thread.score,
  }));

  return (
    <ConsumerShellServer locale={locale}>
      <ConsumerHomeScreen
        labels={buildHomeLabels(locale)}
        latestItems={latestItems}
        continueWatching={continueWatching}
        becauseYouWatched={becauseYouWatched}
        roles={viewer.user.roles}
        savedItems={savedItems}
        sessions={sessionRows}
        threads={threadRows}
        viewerName={viewer.user.displayName}
      />
    </ConsumerShellServer>
  );
}
