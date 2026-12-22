import type { Metadata } from "next";

import {
  countPublishedItems,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { buildLandingLabels } from "@/src/modules/experience/localize";
import { ArchiveLandingScreen } from "@/src/modules/experience/ui/consumer/archive-landing-screen";
import type { ArchiveCardItem } from "@/src/modules/experience/ui/consumer/catalog-types";
import type { ArchiveItemFacet } from "@/src/modules/experience/ui/consumer/catalog-types";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import {
  countVerifiedScholars,
  getUserProfilesByIds,
} from "@/src/modules/identity/application/auth-service";
import { withTransientPostgresRetry } from "@/src/modules/platform/infrastructure/postgres-config";
import { listMostWatchedEpisodes } from "@/src/modules/watch-progress/application/watch-progress-service";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../i18n";

import { ConsumerShellServer } from "../../consumer-shell-server";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/",
    title: t(locale, "marketing.landing.metaTitle"),
    description: t(locale, "marketing.landing.metaDescription"),
  });
}

/**
 * Root entry point (`/`): the public cinematic Archive landing — a featured-research hero, curated
 * research episodes, the scholarly ecosystem overview, and the institutional inquiry desk. A signed-in
 * member is redirected to their reading desk (`/home`) by the page-edge Worker before the cache
 * (`cacheable-public-surface.md` §7.2), so the page is a pure Lane B artifact with no client hole.
 */
export default async function RootArchiveHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const [publishedPage, episodeCount, scholarCount, episodePage, mostWatched] =
    await withTransientPostgresRetry(() =>
      Promise.all([
        listPublishedItems({ limit: 12 }),
        countPublishedItems(),
        countVerifiedScholars(),
        listPublishedEpisodes({ limit: 12 }),
        listMostWatchedEpisodes({ limit: 10, windowDays: 30 }).catch(() => []),
      ]),
    );

  const published = publishedPage.items;
  const itemIdByEpisodeId = new Map(
    episodePage.episodes.map((entry) => [entry.id, entry.researchItemId]),
  );
  const rankByItemId = new Map<string, number>();
  for (const stat of mostWatched) {
    const itemId = itemIdByEpisodeId.get(stat.episodeId);
    if (itemId && !rankByItemId.has(itemId)) {
      rankByItemId.set(itemId, rankByItemId.size);
    }
  }

  // The real access level (free / members-only) of each monograph's published episode, so the
  // featured hero and every curated card carries its access marker (`US-1.1`). An item with no
  // published episode has no facet and shows no marker.
  const episodeFacetsByItemId = new Map<string, ArchiveItemFacet>(
    episodePage.episodes.map((entry) => [
      entry.researchItemId,
      {
        discipline: entry.discipline,
        durationSeconds: entry.durationSeconds,
        accessLevel: entry.accessLevel,
      },
    ]),
  );
  const authorIds = published
    .map((item) => item.authorId)
    .filter((id): id is string => Boolean(id));
  const profiles =
    authorIds.length > 0
      ? await withTransientPostgresRetry(() => getUserProfilesByIds(authorIds))
      : [];
  const authorMap = new Map(profiles.map((p) => [p.id, p.displayName]));

  const items: ArchiveCardItem[] = [...published]
    .sort((a, b) => {
      const rankA = rankByItemId.get(a.id);
      const rankB = rankByItemId.get(b.id);
      if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
      if (rankA !== undefined) return -1;
      if (rankB !== undefined) return 1;
      return 0;
    })
    .map((item) => ({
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
  }));

  return (
    <ConsumerShellServer locale={locale} heroOverlay>
      <ArchiveLandingScreen
        locale={locale}
        items={items}
        labels={buildLandingLabels(locale)}
        stats={{ episodeCount, scholarCount }}
        episodeFacetsByItemId={episodeFacetsByItemId}
      />
    </ConsumerShellServer>
  );
}
